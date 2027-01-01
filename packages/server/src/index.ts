import "dotenv/config";
import { createServer } from "node:http";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import jwt from "jsonwebtoken";
import { Server as SocketServer } from "socket.io";
import { db } from "./db.js";
import { getLocation } from "./locations.js";

const app = express();
const httpServer = createServer(app);
const port = Number(process.env.PORT ?? 3001);
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error("JWT_SECRET 必须设置为至少 32 个字符。");
}

const officeName = process.env.OFFICE_NAME?.trim() || "团队办公室";
if (officeName.length < 2 || officeName.length > 60) {
  throw new Error("OFFICE_NAME 长度必须为 2 至 60 个字符。");
}
function getConfiguredOfficeLocation() {
  const location = getLocation(process.env.OFFICE_LOCATION_ID ?? "remote");
  if (!location) {
    throw new Error("OFFICE_LOCATION_ID 不是有效的办公室地点。");
  }
  return location;
}
const officeLocation = getConfiguredOfficeLocation();

const allowedOrigins = (process.env.CLIENT_ORIGIN ?? "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
function getIceServers() {
  let parsed: unknown;
  try {
    parsed = JSON.parse(process.env.ICE_SERVERS_JSON ?? "[]");
  } catch {
    throw new Error("ICE_SERVERS_JSON 必须是有效的 JSON 数组。");
  }
  if (!Array.isArray(parsed) || parsed.some((server) => !isRecord(server)
    || !(typeof server.urls === "string" || Array.isArray(server.urls)
      && server.urls.length > 0 && server.urls.every((url) => typeof url === "string"))
    || server.username !== undefined && typeof server.username !== "string"
    || server.credential !== undefined && typeof server.credential !== "string")) {
    throw new Error("ICE_SERVERS_JSON 必须是包含有效 urls 的 ICE 服务器 JSON 数组。");
  }
  return parsed;
}
const iceServers = getIceServers();

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error("该来源未获 CORS 许可。"));
  },
}));
app.use(express.json({ limit: "16kb" }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "登录尝试次数过多，请 15 分钟后重试。" },
});

const scrypt = promisify(scryptCallback);

type OfficeMember = {
  socketId: string;
  email: string;
  canViewScreen: boolean;
  sharingScreen: boolean;
  viewers: Set<string>;
};
const officeMembers = new Map<string, OfficeMember>();
const realtime = new SocketServer(httpServer, {
  cors: { origin: allowedOrigins },
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function broadcastMembers() {
  realtime.emit("office:members", Array.from(officeMembers, ([id, member]) => ({
    id,
    name: member.email.split("@")[0],
    sharingScreen: member.canViewScreen && member.sharingScreen,
  })));
}

function sendToMember(userId: string, event: string, payload: unknown) {
  const member = officeMembers.get(userId);
  if (member) realtime.to(member.socketId).emit(event, payload);
}

function stopScreenShare(userId: string, member: OfficeMember) {
  for (const viewerId of member.viewers) {
    sendToMember(viewerId, "screen:stopped", { userId });
  }
  member.viewers.clear();
}

realtime.use((socket, next) => {
  const token = socket.handshake.auth.token;
  if (typeof token !== "string") {
    next(new Error("请先登录后加入办公室。"));
    return;
  }
  try {
    const payload = jwt.verify(token, jwtSecret!);
    if (typeof payload === "string" || typeof payload.sub !== "string") {
      next(new Error("登录状态无效，请重新登录。"));
      return;
    }
    const user = db.prepare("SELECT email FROM users WHERE id = ?").get(payload.sub) as { email: string } | undefined;
    if (!user) {
      next(new Error("未找到此账号。"));
      return;
    }
    socket.data.userId = payload.sub;
    socket.data.email = user.email;
    next();
  } catch {
    next(new Error("登录状态已过期，请重新登录。"));
  }
});

realtime.on("connection", (socket) => {
  const userId = socket.data.userId as string;
  const previous = officeMembers.get(userId);
  if (previous) {
    stopScreenShare(userId, previous);
    realtime.sockets.sockets.get(previous.socketId)?.disconnect(true);
  }
  officeMembers.set(userId, {
    socketId: socket.id,
    email: socket.data.email as string,
    canViewScreen: false,
    sharingScreen: false,
    viewers: new Set(),
  });
  socket.emit("office:ice-servers", iceServers);
  socket.emit("office:members", Array.from(officeMembers, ([id, member]) => ({
    id,
    name: member.email.split("@")[0],
    sharingScreen: member.canViewScreen && member.sharingScreen,
  })));
  broadcastMembers();

  socket.on("screen:settings", (settings: unknown) => {
    const member = officeMembers.get(userId);
    if (!member || member.socketId !== socket.id || !isRecord(settings)
      || typeof settings.canViewScreen !== "boolean" || typeof settings.sharingScreen !== "boolean") return;
    const wasSharing = member.canViewScreen && member.sharingScreen;
    member.canViewScreen = settings.canViewScreen;
    member.sharingScreen = settings.sharingScreen;
    if (wasSharing && !(member.canViewScreen && member.sharingScreen)) stopScreenShare(userId, member);
    broadcastMembers();
  });

  socket.on("screen:offer", (message: unknown) => {
    if (!isRecord(message) || typeof message.targetUserId !== "string" || !isRecord(message.description)
      || message.description.type !== "offer" || typeof message.description.sdp !== "string"
      || message.description.sdp.length > 200_000) return;
    const viewer = officeMembers.get(userId);
    const sharer = officeMembers.get(message.targetUserId);
    if (!viewer || !sharer || userId === message.targetUserId
      || !sharer.canViewScreen || !sharer.sharingScreen) return;
    sharer.viewers.add(userId);
    sendToMember(message.targetUserId, "screen:offer", {
      fromUserId: userId,
      fromName: viewer.email.split("@")[0],
      description: message.description,
    });
  });

  socket.on("screen:answer", (message: unknown) => {
    if (!isRecord(message) || typeof message.targetUserId !== "string" || !isRecord(message.description)
      || message.description.type !== "answer" || typeof message.description.sdp !== "string"
      || message.description.sdp.length > 200_000) return;
    const sharer = officeMembers.get(userId);
    if (!sharer?.canViewScreen || !sharer.sharingScreen || !sharer.viewers.has(message.targetUserId)) return;
    sendToMember(message.targetUserId, "screen:answer", {
      fromUserId: userId,
      description: message.description,
    });
  });

  socket.on("screen:ice", (message: unknown) => {
    if (!isRecord(message) || typeof message.targetUserId !== "string" || !isRecord(message.candidate)
      || (message.candidate.candidate !== null
        && (typeof message.candidate.candidate !== "string" || message.candidate.candidate.length > 5_000))) return;
    const sender = officeMembers.get(userId);
    const target = officeMembers.get(message.targetUserId);
    if (!sender || !target) return;
    const authorized = sender.viewers.has(message.targetUserId)
      || target.viewers.has(userId) && target.canViewScreen && target.sharingScreen;
    if (!authorized) return;
    sendToMember(message.targetUserId, "screen:ice", { fromUserId: userId, candidate: message.candidate });
  });

  socket.on("screen:leave", (message: unknown) => {
    if (!isRecord(message) || typeof message.targetUserId !== "string") return;
    const sharer = officeMembers.get(message.targetUserId);
    if (sharer?.viewers.delete(userId)) sendToMember(message.targetUserId, "screen:left", { userId });
  });

  socket.on("disconnect", () => {
    const member = officeMembers.get(userId);
    if (!member || member.socketId !== socket.id) return;
    stopScreenShare(userId, member);
    officeMembers.delete(userId);
    for (const [otherId, otherMember] of officeMembers) {
      if (otherMember.viewers.delete(userId)) sendToMember(otherId, "screen:left", { userId });
    }
    broadcastMembers();
  });
});

type UserRow = {
  id: string;
  email: string;
  password_hash: string;
};

function asyncRoute(
  handler: (request: Request, response: Response, next: NextFunction) => Promise<void>,
) {
  return (request: Request, response: Response, next: NextFunction) => {
    void handler(request, response, next).catch(next);
  };
}

async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString("hex")}`;
}

async function verifyPassword(password: string, stored: string) {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = (await scrypt(password, salt, expected.length)) as Buffer;
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function issueToken(user: Pick<UserRow, "id" | "email">) {
  return jwt.sign({ sub: user.id, email: user.email }, jwtSecret!, { expiresIn: "7d" });
}

function requireAuth(request: Request, response: Response, next: NextFunction) {
  const [scheme, token] = (request.header("authorization") ?? "").split(" ");
  if (scheme !== "Bearer" || !token) {
    response.status(401).json({ error: "请先登录后继续操作。" });
    return;
  }
  try {
    const payload = jwt.verify(token, jwtSecret!);
    if (typeof payload === "string" || typeof payload.sub !== "string") {
      response.status(401).json({ error: "登录状态无效，请重新登录。" });
      return;
    }
    response.locals.userId = payload.sub;
    next();
  } catch {
    response.status(401).json({ error: "登录状态已过期，请重新登录。" });
  }
}

function getAccount(userId: string) {
  const user = db.prepare(`
    SELECT id, email FROM users WHERE id = ?
  `).get(userId) as Omit<UserRow, "password_hash"> | undefined;
  if (!user) return undefined;
  const rooms = db.prepare(`
    SELECT id, name, capacity FROM rooms ORDER BY created_at, name
  `).all();
  return {
    id: user.id,
    email: user.email,
    office: {
      name: officeName,
      location: `${officeLocation.city} · ${officeLocation.name}`,
    },
    rooms,
  };
}

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.post("/api/auth/register", authLimiter, asyncRoute(async (request, response) => {
  const email = typeof request.body.email === "string" ? request.body.email.trim().toLowerCase() : "";
  const password = typeof request.body.password === "string" ? request.body.password : "";

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    response.status(400).json({ error: "请输入有效的邮箱地址。" });
    return;
  }
  if (password.length < 8 || password.length > 200) {
    response.status(400).json({ error: "密码长度需为 8 至 200 个字符。" });
    return;
  }
  const id = randomUUID();
  try {
    const passwordHash = await hashPassword(password);
    db.prepare("INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)")
      .run(id, email, passwordHash);
  } catch (error) {
    if (error instanceof Error && error.message.includes("UNIQUE constraint failed: users.email")) {
      response.status(409).json({ error: "该邮箱已注册账号。" });
      return;
    }
    throw error;
  }

  const user = db.prepare("SELECT id, email FROM users WHERE id = ?").get(id) as Pick<UserRow, "id" | "email">;
  response.status(201).json({ token: issueToken(user), account: getAccount(id) });
}));

app.post("/api/auth/login", authLimiter, asyncRoute(async (request, response) => {
  const email = typeof request.body.email === "string" ? request.body.email.trim().toLowerCase() : "";
  const password = typeof request.body.password === "string" ? request.body.password : "";
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as UserRow | undefined;
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    response.status(401).json({ error: "邮箱或密码不正确。" });
    return;
  }
  response.json({ token: issueToken(user), account: getAccount(user.id) });
}));

app.get("/api/me", requireAuth, (request, response) => {
  const account = getAccount(response.locals.userId as string);
  if (!account) {
    response.status(404).json({ error: "未找到此账号。" });
    return;
  }
  response.json({ account });
});

app.post("/api/rooms", requireAuth, (request, response) => {
  const name = typeof request.body.name === "string" ? request.body.name.trim() : "";
  const capacity = Number(request.body.capacity);
  if (name.length < 2 || name.length > 40 || !Number.isInteger(capacity) || capacity < 1 || capacity > 50) {
    response.status(400).json({ error: "会议室名称需为 2 至 40 个字符，座位数需为 1 至 50。" });
    return;
  }
  const room = { id: randomUUID(), name, capacity };
  db.prepare("INSERT INTO rooms (id, name, capacity) VALUES (?, ?, ?)")
    .run(room.id, room.name, room.capacity);
  response.status(201).json({ room });
});

app.delete("/api/rooms/:id", requireAuth, (request, response) => {
  const result = db.prepare("DELETE FROM rooms WHERE id = ?")
    .run(request.params.id);
  if (result.changes === 0) {
    response.status(404).json({ error: "未找到该会议室。" });
    return;
  }
  response.status(204).end();
});

app.use((_request, response) => {
  response.status(404).json({ error: "未找到此接口。" });
});

app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  console.error(error);
  response.status(500).json({ error: "服务暂时出错，请稍后重试。" });
});

httpServer.listen(port, () => {
  console.log(`TabOffice 服务端已启动：http://localhost:${port}`);
});

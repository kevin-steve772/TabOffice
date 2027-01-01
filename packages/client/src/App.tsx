import { lazy, Suspense, useEffect, useState, type FormEvent, type ReactNode } from "react";

const API_BASE = (import.meta.env.VITE_API_URL ?? "http://localhost:3001/api").replace(/\/$/, "");
const TOKEN_KEY = "taboffice-session";
const OfficeWorld = lazy(() => import("./OfficeWorld"));

type Room = { id: string; name: string; capacity: number };
type Account = {
  id: string;
  email: string;
  office: { name: string; location: string };
  rooms: Room[];
};
type ApiError = { error?: string };

function getErrorMessage(caught: unknown, fallback: string) {
  if (caught instanceof TypeError) return fallback;
  return caught instanceof Error ? caught.message : fallback;
}

async function request<T>(path: string, token?: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as ApiError;
    throw new Error(body.error ?? "请求未能完成，请稍后重试。");
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    door: <><path d="M4 21h16M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17" /><path d="M14 12h.01" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    arrow: <><path d="M7 17 17 7M7 7h10v10" /></>,
    logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5M21 12H9" /></>,
    sparkle: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" /><path d="m19 14 .9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14Z" /></>,
    trash: <><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6" /><path d="M10 11v5m4-5v5" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    chevron: <path d="m9 18 6-6-6-6" />,
  };
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
  );
}

function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) ?? "");
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roomName, setRoomName] = useState("");
  const [capacity, setCapacity] = useState("6");
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function initialize() {
      if (token) {
        try {
          const result = await request<{ account: Account }>("/me", token);
          if (!active) return;
          setAccount(result.account);
        } catch (caught) {
          if (!active) return;
          sessionStorage.removeItem(TOKEN_KEY);
          setToken("");
          setError(getErrorMessage(caught, "登录状态已过期，请重新登录。"));
        }
      }
      if (active) setLoading(false);
    }
    void initialize();
    return () => { active = false; };
  }, []);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const path = authMode === "register" ? "/auth/register" : "/auth/login";
      const result = await request<{ token: string; account: Account }>(path, undefined, {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      sessionStorage.setItem(TOKEN_KEY, result.token);
      setToken(result.token);
      setAccount(result.account);
      setNotice(authMode === "register" ? "成员账号已创建，欢迎加入团队办公室！" : "欢迎回到团队办公室。");
    } catch (caught) {
      setError(getErrorMessage(caught, "登录或注册失败，请稍后重试。"));
    } finally {
      setBusy(false);
    }
  }

  async function addRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !account) return;
    setBusy(true);
    setError("");
    try {
      const result = await request<{ room: Room }>("/rooms", token, {
        method: "POST",
        body: JSON.stringify({ name: roomName, capacity }),
      });
      setAccount({ ...account, rooms: [...account.rooms, result.room] });
      setSelectedRoomId(result.room.id);
      setRoomName("");
      setCapacity("6");
      setNotice("会议室已添加。");
    } catch (caught) {
      setError(getErrorMessage(caught, "无法添加会议室，请稍后重试。"));
    } finally {
      setBusy(false);
    }
  }

  async function removeRoom(roomId: string) {
    if (!token || !account) return;
    setBusy(true);
    setError("");
    try {
      await request<void>(`/rooms/${encodeURIComponent(roomId)}`, token, { method: "DELETE" });
      setAccount({ ...account, rooms: account.rooms.filter((room) => room.id !== roomId) });
      if (selectedRoomId === roomId) setSelectedRoomId(null);
      setNotice("会议室已删除。");
    } catch (caught) {
      setError(getErrorMessage(caught, "无法删除会议室，请稍后重试。"));
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken("");
    setAccount(null);
    setSelectedRoomId(null);
    setPassword("");
    setNotice("");
    setError("");
  }

  if (loading) {
    return <main className="loading-screen"><span className="brand-mark"><Icon name="sparkle" /></span><span>正在打开你的办公室…</span></main>;
  }

  if (!account) {
    return (
      <main className="auth-page">
        <section className="auth-story">
          <div className="brand"><span className="brand-mark"><Icon name="sparkle" /></span><span>taboffice</span></div>
          <div className="story-copy">
            <span className="eyebrow"><span className="live-dot" /> 一个团队，一间办公室</span>
            <h1>同一空间，<br /><em>并肩工作。</em></h1>
            <p>团队自托管办公室服务，员工创建成员账号即可加入，一起工作与交流。</p>
            <div className="story-note"><span className="note-icon"><Icon name="door" /></span><span><strong>团队共享的线上办公室</strong><small>成员账号登录后即可进入。</small></span><Icon name="arrow" size={17} /></div>
          </div>
          <div className="story-footer">让好想法，在这里发生。<span>© TabOffice</span></div>
        </section>
        <section className="auth-panel">
          <div className="auth-topline">加入团队办公室<button className="text-button" onClick={() => { setAuthMode(authMode === "register" ? "login" : "register"); setError(""); }}>{authMode === "register" ? "已有成员账号？登录" : "创建成员账号"}</button></div>
          <div className="auth-form-wrap">
            <span className="eyebrow muted-eyebrow">{authMode === "register" ? "团队自托管办公室" : "成员登录"}</span>
            <h2>{authMode === "register" ? "创建成员账号" : "欢迎回来"}</h2>
            <p className="form-intro">{authMode === "register" ? "注册后即可加入团队现有的办公室。" : "登录后进入团队共享工作空间。"} </p>
            {error && <div role="alert" className="alert error-alert">{error}</div>}
            <form className="auth-form" onSubmit={submitAuth}>
              <label>邮箱地址<input type="email" autoComplete="email" placeholder="you@company.com" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
              <label>密码<input type="password" autoComplete={authMode === "register" ? "new-password" : "current-password"} placeholder="至少 8 个字符" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
              <button className="button primary-button auth-submit" disabled={busy}>
                {busy ? "请稍候…" : authMode === "register" ? "加入团队办公室" : "登录"}
                {!busy && <Icon name="chevron" size={17} />}
              </button>
            </form>
            <div className="secure-note"><Icon name="check" size={15} /> 一个办公室，团队成员共同使用</div>
          </div>
          <div className="auth-legal">欢迎在这里友善交流，专注创造。</div>
        </section>
      </main>
    );
  }

  const firstName = account.email.split("@")[0];
  const initials = account.email.slice(0, 1).toUpperCase();
  const clock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const selectedRoom = account.rooms.find((room) => room.id === selectedRoomId);

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand sidebar-brand" href="#" aria-label="TabOffice 首页"><span className="brand-mark"><Icon name="sparkle" /></span><span>taboffice</span></a>
        <div className="workspace-switcher"><span className="workspace-avatar">{account.office.name.slice(0, 1).toUpperCase()}</span><span className="workspace-meta"><strong>{account.office.name}</strong><small>团队工作区</small></span><span className="switcher-dots">···</span></div>
        <span className="side-label">工作空间</span>
        <nav className="side-nav"><a className="nav-item active" href="#overview"><Icon name="grid" size={18} /> 概览</a><a className="nav-item" href="#rooms"><Icon name="door" size={18} /> 会议室 <span className="nav-count">{account.rooms.length}</span></a></nav>
        <div className="sidebar-bottom">
          <div className="help-card"><span className="help-sparkle"><Icon name="sparkle" size={16} /></span><strong>团队自托管空间</strong><p>办公室由服务端统一配置，所有成员共享会议室。</p><a href="#settings">查看办公室信息 <Icon name="arrow" size={13} /></a></div>
          <button className="profile-button" onClick={signOut} aria-label="退出登录"><span className="profile-avatar">{initials}</span><span className="profile-meta"><strong>{firstName}</strong><small>{account.email}</small></span><Icon name="logout" size={17} /></button>
        </div>
      </aside>
      <section className="main-area" id="overview">
        <header className="topbar"><div className="breadcrumb">团队工作区 <Icon name="chevron" size={14} /> <strong>概览</strong></div><div className="topbar-right"><span className="online-indicator"><i /> 团队成员共用</span><span className="topbar-avatar">{initials}</span></div></header>
        <div className="content game-content">
          <div className="welcome-row game-welcome"><div><span className="eyebrow muted-eyebrow">团队线上办公室</span><h1>欢迎加入，{firstName}<span className="wave">✳</span></h1><p>在 3D 办公空间中自由探索、选择会议室。</p></div><div className="date-pill"><Icon name="clock" size={16} /> {clock} 本地时间</div></div>
          {error && <div role="alert" className="alert error-alert dashboard-alert">{error}</div>}
          {notice && <div role="status" className="alert success-alert"><Icon name="check" size={16} /> {notice}<button onClick={() => setNotice("")} aria-label="关闭提示">×</button></div>}
          <div className="world-layout">
            <div className="world-stage-column">
              <Suspense fallback={<div className="office-world world-loading" role="status">正在加载 3D 办公室…</div>}>
                <OfficeWorld rooms={account.rooms} selectedRoomId={selectedRoomId} onRoomSelect={setSelectedRoomId} />
              </Suspense>
            </div>
            <aside className="world-panel">
              <section className="world-panel-card world-office-card" id="settings">
                <span className="world-panel-kicker"><Icon name="pin" size={15} /> 团队办公室</span>
                <h2>{account.office.name}</h2>
                <p>{account.office.location} <span>·</span> 所有成员共用</p>
              </section>
              <section className="world-panel-card world-rooms-card" id="rooms">
                <div className="world-panel-heading"><div><span className="eyebrow muted-eyebrow">共享空间</span><h2>会议室</h2></div><span className="room-total">{account.rooms.length}</span></div>
                <div className="world-room-list">
                  {account.rooms.map((room) => (
                    <div className={`world-room-row${room.id === selectedRoomId ? " selected" : ""}`} key={room.id}>
                      <button className="world-room-select" onClick={() => setSelectedRoomId(room.id)} aria-pressed={room.id === selectedRoomId}>
                        <span className="world-room-icon"><Icon name="door" size={16} /></span>
                        <span className="world-room-copy"><strong>{room.name}</strong><small>{room.capacity} 个座位 · 点击前往</small></span>
                      </button>
                      <button className="icon-button world-room-delete" onClick={() => void removeRoom(room.id)} disabled={busy} aria-label={`删除${room.name}`} title="删除共享会议室"><Icon name="trash" size={15} /></button>
                    </div>
                  ))}
                </div>
              </section>
              <section className="world-panel-card world-add-card">
                <div className="world-panel-heading"><div><span className="eyebrow muted-eyebrow">团队共享</span><h2>添加会议室</h2></div><span className="world-add-symbol"><Icon name="plus" size={17} /></span></div>
                <form className="settings-form world-add-form" onSubmit={addRoom}>
                  <label>会议室名称<input id="new-room-name" value={roomName} maxLength={40} minLength={2} onChange={(event) => setRoomName(event.target.value)} placeholder="例如：灵感工坊" required /></label>
                  <label>座位数量<select value={capacity} onChange={(event) => setCapacity(event.target.value)}>{[1, 2, 4, 6, 8, 12, 20, 50].map((seats) => <option key={seats} value={seats}>{seats} 个座位</option>)}</select></label>
                  <button className="button dark-button" disabled={busy}>创建共享会议室 <Icon name="plus" size={15} /></button>
                </form>
              </section>
              {selectedRoom && <div className="world-selected-note"><Icon name="check" size={15} /> 已选择「{selectedRoom.name}」，角色将前往该会议室。</div>}
            </aside>
          </div>
          <footer className="dashboard-footer"><span>WASD 移动 · 拖动鼠标旋转视角 · 点击地面移动</span><span><Icon name="pin" size={14} /> {account.office.location} · TabOffice</span></footer>
        </div>
      </section>
    </main>
  );
}

export default App;

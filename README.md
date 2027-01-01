# TabOffice

TabOffice 是一个团队自托管的线上办公室。**一个服务端实例对应一个办公室**：团队部署并配置服务端，员工自行创建成员账号后即可登录；同一实例中的成员共用办公室信息和会议室。登录后的主界面是独立搭建的 Three.js 低多边形 3D 办公空间。

客户端是可独立部署的静态 React 网站，服务端使用 Node.js、Express 和 SQLite。可用 WASD/方向键移动、拖动鼠标旋转视角、滚轮缩放，并点击地面移动或点击会议室前往。空间设计参考了 [TabTown](https://github.com/angushushu/tabtown) 等虚拟空间项目；场景使用本项目独立编写的几何体，不复用其代码或素材。

可点击 3D 场景中的“坐到我的工位”让角色走到分配的工位并坐下；按 WASD 移动或点击“起身”即可离开。右侧“屏幕与同事”区域显示在线成员。屏幕默认不可见；成员必须先允许查看，再主动点击“选择屏幕并开始共享”并通过浏览器选择要共享的屏幕。同事可以选择查看共享画面；关闭授权、停止共享、结束浏览器屏幕选择或离开办公室都会停止传输。

## 本地运行

要求 Node.js 20 或更高版本。

```sh
npm install
cp packages/server/.env.example packages/server/.env
```

在 `packages/server/.env` 中设置至少 32 个字符的随机 `JWT_SECRET`。可通过 `openssl rand -base64 48` 生成。配置此服务端所运营的办公室：

```dotenv
OFFICE_NAME=青岚工作室
OFFICE_LOCATION_ID=asia-pacific
```

地点 ID 可选 `americas`、`europe`、`asia-pacific` 或 `remote`。启动客户端和服务端：

```sh
npm run dev
```

客户端地址为 `http://localhost:5173`，API 地址为 `http://localhost:3001`。SQLite 数据默认保存在 `packages/server/data/taboffice.sqlite`。可分别使用 `npm run dev:client` 或 `npm run dev:server` 单独启动。

## 部署

先运行 `npm run build`。

- **客户端：** 将 `packages/client/dist` 发布为静态网站，并在构建时设置 `VITE_API_URL` 为服务端公开 API 地址（包含 `/api`）。部署到 GitHub Pages 项目站点时，同时设置 `VITE_BASE_PATH=/taboffice/`。
- **服务端：** 在有持久化磁盘的环境中运行 `npm start`。配置 `JWT_SECRET`、`OFFICE_NAME`、`OFFICE_LOCATION_ID`、`CLIENT_ORIGIN`（精确的客户端来源，不包含路径），可选配置 `DATABASE_PATH`。允许多个客户端来源时用逗号分隔。生产环境请启用 HTTPS。
- **实时协作：** 服务端使用同一个 HTTP 端口提供 Socket.IO 信令；反向代理需允许 WebSocket 升级。跨网络屏幕连接需要配置可用的 STUN/TURN 服务，设置 `ICE_SERVERS_JSON` 为 ICE 服务器 JSON 数组，例如 `[{\"urls\":\"turn:turn.example.com:3478\",\"username\":\"团队凭据\",\"credential\":\"团队密码\"}]`。TURN 凭据会发给已登录的办公室成员以建立浏览器直连，请按团队信任边界配置短期凭据。屏幕采集仅支持 HTTPS 或 localhost，并由浏览器显示选择与授权提示。

`OFFICE_NAME` 和 `OFFICE_LOCATION_ID` 是整个服务端实例的统一办公室配置；修改后重启服务端即可。员工注册时只创建成员账号，不会创建或选择办公室。所有成员都能查看并增删团队共享会议室。

从旧版数据库升级时，已有成员账号会保留；原先各账号的会议室会合并到同一办公室，名称和座位数完全相同的房间会合并，旧默认房间名会转换为中文。

## API

- `GET /api/health`
- `POST /api/auth/register`、`POST /api/auth/login`
- `GET /api/me`
- `POST /api/rooms`、`DELETE /api/rooms/:id`

需要登录的接口使用 `Authorization: Bearer <token>`。

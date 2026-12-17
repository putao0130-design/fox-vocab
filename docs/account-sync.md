# 可选的邮箱账号同步（未上线）

请不要合并这个 pull request，也不要把它部署到 GitHub Pages。不要在生产项目 `zkvscutsjspzuteogfet` 上运行本说明里的 SQL，也不要发信给正在用的学习邮箱，除非 Ariel 之后明确说可以。

现有的配对码同步没有改。不登录的人照常背单词。

本分支没有连接生产数据库，也没有部署 Edge Function。测试用的是本机 IndexedDB 替身和内存里的会话服务器，数据都是样本。

## 还没做的服务器设置

这些步骤都还没有执行。

1. 打开现有免费项目 `zkvscutsjspzuteogfet` 的 SQL Editor，新建查询，粘贴 `supabase/migrations/002_dogverb_account_sync.sql` 全文再运行。不要改脚本，不要把密钥贴进查询。
2. Project Settings → Data API 里，给新表自动授予 `anon` / `authenticated` 的开关保持关闭。脚本自己会收回 `anon` 的表权限，并强制 RLS。
3. Authentication → Sign In / Providers → Email 保持开启。允许新用户注册（`shouldCreateUser` / 邮件注册），这样第一次验证会创建账号，之后同一个邮箱是登录。
4. 把下面两封邮件模板都改成验证码，不要只留魔法链接：
   - Magic link / OTP 模板
   - Confirm signup 模板
   模板里写上 `{{ .Token }}`。Authentication → Email → Email OTP expiration 可以保持默认（最长不要超过一天）。默认 60 秒内不能重复要码。
5. 不需要新建 Supabase 项目，也不要升级付费计划。不需要新的 Edge Function：浏览器在登录之后，用用户自己的 access token 调用下面四个 RPC。账号是 `auth.uid()`，不是页面传来的用户 id。
   - `dogverb_account_push`
   - `dogverb_account_pull`
   - `dogverb_account_preview`
   - `dogverb_account_confirm`
6. 页面里的项目 URL 和 anon/public 密钥仍是 `sync-config.js` 里现有的那一份。不要把 `service_role` 或数据库密码写进仓库。

SQL 还没跑的时候，页面上的「发送验证码」会打到现有项目的 Auth。验收时不要点它。用下面的本地示例。

## 本地测试模式（可以真正点「确认绑定」）

`?accountTest=1` 把整套模拟账号放在浏览器里，不需要一直开着的后端。验证码固定是 `000000`。登录、绑定和同步都写在单独的 IndexedDB 库 `dogverb-account-test-mock` 里；如果这个浏览器没有 IndexedDB，就写在 `localStorage` 的 `foxVocab.accountTestMock.v1`。这和真正的学习记录、配对数据不是同一个库。关掉页面再打开，登录和绑定还在。页面上的「清空测试数据」会清掉这些测试账号，不会清正在用的词书进度。

这个模式不会发信，也不会向任何后端发请求，包括 `supabase.co` 和 `/__account-mock/`。不要把正在用的配对码或学习邮箱填进来。

静态站点用相对路径。地址要带目录结尾的 `/`，查询参数和设置页锚点保持这样：

`/?accountTest=1#settings`

放在子路径时同样成立，例如 `https://<主机>/fox-vocab/?accountTest=1#settings`。服务端只需要按目录提供仓库根目录里的文件。`sw.js` 的作用域是它所在的那一层目录，导航失败时回退的也是这一层的 `./index.html`，不会改写查询参数。

电脑可以在仓库根目录执行：

```bash
python3 -m http.server 8765
```

然后打开：

`http://127.0.0.1:8765/?accountTest=1#settings`

打开后在控制台确认 `window.isSecureContext` 为 `true`。网络面板里不能出现发往 `supabase.co` 的请求，也不能出现 `/__account-mock/`。

手机不要用 `http://<局域网 IP>:8765`，那不算真机验收，也不要用自签证书。把上面这个静态目录放到受信任的 HTTPS 主机上再打开，查询参数仍是 `?accountTest=1#settings`。例如在电脑上用免费的 Cloudflare Quick Tunnel 套住静态服务：

```bash
python3 -m http.server 8765
cloudflared tunnel --url http://127.0.0.1:8765
```

手机打开：

`https://<隧道主机>/?accountTest=1#settings`

手机上同样要看到 `window.isSecureContext === true`，并且没有发往 `supabase.co` 的请求。设备凭证会用 `crypto.subtle`，所以必须是这种安全上下文。

`node tools/account-mock-server.mjs` 仍然可以单独跑，它还是原来的 HTTP 替身。页面在 `?accountTest=1` 下默认不用它。

可以这样验收：

1. 用邮箱 A 登录（验证码 `000000`）。备份并预览后，页面会写明「将绑定到：」加上这个邮箱。点「确认绑定」。再点一次，应提示没有再次导入。
2. 退出登录。学一个词。关掉页面再打开同一个地址。这个词的进度还在本机。
3. 再用另一个邮箱 B 登录（验证码仍是 `000000`）。对同一个学习空间点确认绑定。页面应拒绝，并说明原来的进度没有改动。A 还没上传的记录不会进 B 的账号。

只看界面、不登录时，打开同一个静态站点的 `?demoAccount=1#settings`。那个地址的「确认绑定」是关着的，也不会写入测试账号。

## 只看示例界面

```bash
python3 -m http.server 8765
```

打开 `http://127.0.0.1:8765/?demoAccount=1#settings`。不要打开现网 GitHub Pages。示例模式不会发信，也不会连上现有学习空间。

## 测试

```bash
npm install
node tests/account-sync.test.js
```

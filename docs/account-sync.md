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

## 本地看界面

```bash
python3 -m http.server 8765
```

打开 `http://127.0.0.1:8765/?demoAccount=1#settings`。不要打开现网 GitHub Pages。示例模式不会发信，也不会连上现有学习空间。

## 测试

```bash
npm install
node tests/account-sync.test.js
```

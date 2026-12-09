# Deploy and Host WeKan on Railway

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/new/template/wekan-server?referralCode=sLjDXb&utm_medium=integration&utm_source=button&utm_campaign=wekan)

[WeKan](https://github.com/wekan/wekan) is an open-source kanban board, a self-hosted alternative to Trello. You organise work in boards with swimlanes, lists and cards, and give cards members, labels, due dates, checklists, attachments, comments and time spent; boards can be private, shared with a team or public, and you can import from Trello, CSV or another WeKan. This template runs WeKan 13.50 on Railway with MongoDB, with your administrator ready on the first boot and registration closed.

This is a community template, not made or supported by the WeKan authors.

## About Hosting WeKan

Before deploying, set `ADMIN_EMAIL` to your email (and `ADMIN_USERNAME` if you want a different one than `admin`). Deploy, wait for the green check (the first boot takes a minute or two), open the Railway domain and sign in with `ADMIN_USERNAME` and the password in the WeKan service's `ADMIN_PASSWORD` variable (generated for you). Change the password under your profile afterwards.

**Why the administrator is created for you:** a fresh WeKan server lets anyone register, and the first account becomes the administrator. On a public address that could be a stranger, so on the first boot this template creates your administrator while WeKan listens on localhost only, before the public port opens.

**Who can sign up:** self-registration is closed on the server, not just hidden: WeKan then only accepts a sign-up with an invitation code. Add people from the **Admin Panel > People**, or invite them by email from the Admin Panel's registration settings (needs `MAIL_URL`). Set `ALLOW_SIGNUP=true` to let anyone with the address register. The variable is applied on every boot, so it wins over the Admin Panel switch after a redeploy.

**Your data:** boards, cards, comments and users are in the MongoDB service, on its volume; attachments and avatars are on the WeKan service's volume at `/data`. Redeploys and upgrades keep both.

**Custom domain:** add it under the WeKan service's Settings > Networking, then set `ROOT_URL=https://boards.example.com` and redeploy.

**Email (optional):** invitations, password resets and due-date notifications need SMTP in `MAIL_URL`, for example `smtps://user:password@smtp.example.com:465`, and a sender in `MAIL_FROM`. Railway allows outbound SMTP on the Pro plan only. Without it, an administrator can still add people and set their passwords in the Admin Panel.

## Common Use Cases

- A team kanban board for sprints, support queues or editorial calendars
- Replacing a paid Trello plan with boards your team owns, importing the old Trello boards
- Personal task and project tracking with checklists, due dates and labels
- Public roadmap or status boards shared read-only with customers
- Tracking time spent on cards, alongside tools like Titra

## Dependencies for WeKan Hosting

- MongoDB (included)
- For email: SMTP on Railway's Pro plan (optional)

### Deployment Dependencies

- [WeKan on GitHub](https://github.com/wekan/wekan)
- [WeKan documentation](https://github.com/wekan/wekan/wiki)
- [Template source](https://github.com/two-workspaces/wekan)

### Implementation Details

- **Services:** WeKan and MongoDB 8.0 on Railway's private network.
- **Secrets:** the administrator password and the MongoDB root password are generated per deploy.
- **Registration closed for real:** WeKan's "disable self-registration" setting is set on the server from `ALLOW_SIGNUP` on every boot, so account creation without an invitation code is refused both in the browser and over WeKan's API.
- **Never crash-looping on a variable:** if `ADMIN_EMAIL` isn't an email address, `ADMIN_PASSWORD` is shorter than 12 characters, `ROOT_URL` doesn't start with https://, or MongoDB can't be reached, the service shows a page saying what to fix instead of restarting over and over, and the deploy logs say the same.
- **Image:** upstream's official `ghcr.io/wekan/wekan:v13.50`, pinned, plus a small Node entrypoint (the image has no shell) that also makes the volume writable for WeKan's own user.
- **Memory:** in testing with six boards and 300 cards, WeKan used about 0.2 GB under a 0.5 GB limit (it sizes its heap to the limit, so it takes up to about 0.45 GB when given 1 GB) and MongoDB about 0.3 GB (its cache is capped at 256 MB), so both fit the smallest plans; the first boot ran under a 0.5 GB limit on each.

## Why Deploy WeKan on Railway?

Railway is a singular platform to deploy your infrastructure stack. Railway will host your infrastructure so you don't have to deal with configuration, while allowing you to vertically and horizontally scale it.

By deploying WeKan on Railway, you are one step closer to supporting a complete full-stack application with minimal burden. Host your servers, databases, AI agents, and more on Railway.

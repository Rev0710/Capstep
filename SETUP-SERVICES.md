# Setting up the optional services

Capstep works without any of these. Each one stays off until you add its key.
Never paste keys into chat or commit them to GitHub. Add them only in the Render or Vercel dashboard.

## 1. Your admin account after this update (do this first)

Admin accounts now need two-step login.

1. Deploy, then log out and log in again with your admin account.
2. Capstep shows a QR code. Install **Google Authenticator** or **Microsoft Authenticator** on your phone and scan it.
3. Type the 6-digit code. Capstep then shows **8 backup codes**. Save them in a password manager or print them. Each works once if you lose your phone.

If an admin loses both their phone and backup codes, another admin can open **Admin → Users → Reset two-step login**.
If you are the only admin, make a second admin first, so you are never locked out.

## 2. Email check at sign-up (Resend)

When this is on, new accounts get a link by email and must open it before they can open projects.
Accounts made before this was turned on are not affected.

1. Make a free account at resend.com (100 emails a day).
2. Under **Domains**, add a domain you own and add the DNS records it shows. Resend can send to everyone only from a verified domain.
3. Under **API Keys**, create a key with **Sending access**.
4. In **Render → capstep-api → Environment**, add:
   - `RESEND_API_KEY`: the key
   - `EMAIL_FROM`: for example `Capstep <hello@yourdomain.com>`, with an address on the verified domain
   - `APP_URL`: `https://capstep.vercel.app`
5. Save. Render restarts the server, then sign up with a test Gmail to check that the email arrives. Check Spam too.

To turn it off again, delete `RESEND_API_KEY`.

## 3. Error reports (Sentry)

When this is on, Sentry tells you when something breaks for a student, with the error and the page.
It does not send passwords, cookies, typed text, adviser links or form contents.

1. Make a free account at sentry.io and create two projects: **Node.js** (server) and **React** (app).
2. Copy each project's **DSN**.
3. Render: add `SENTRY_DSN` with the Node.js DSN.
4. Vercel → capstep → Settings → Environment Variables: add `VITE_SENTRY_DSN` with the React DSN, then **redeploy**, because Vercel reads it when it builds.

## 4. Database backups (MongoDB Atlas)

Free M0 clusters do not include automatic backups. Check your cluster's **Backup** tab to see what your plan offers. You have two choices:

- **Paid:** upgrade the cluster to a tier with Cloud Backup, then turn on daily snapshots in the Backup tab.
- **Free, by hand:** install the **MongoDB Database Tools** from mongodb.com, then run this once a week. Type your own connection string, and keep the folder somewhere private:

  ```
  mongodump --uri "<your Atlas connection string>" --out "capstep-backup-YYYY-MM-DD"
  ```

  To restore a backup into an empty database, use `mongorestore --uri "<connection string>" "capstep-backup-YYYY-MM-DD"`.

## 5. Slow first load (Render free plan)

Render's free plan puts the server to sleep after 15 minutes with no visitors. The next visit then waits about a minute.

- **Paid:** switch capstep-api to the Starter plan in Render. It never sleeps.
- **Free:** make a free monitor at uptimerobot.com that opens `https://capstep-api.onrender.com/api/health` every 5 minutes. One service kept awake fits within Render's 750 free hours a month.

## 6. Instructors and class sections

1. An admin opens **Admin → Users** and changes the teacher's role to **Instructor**.
2. The instructor opens **Sections**, creates one per class (for example "BSIT 4A"), and shares its code.
3. Team leaders type the code in their project's **Details → Class section**.
4. The instructor sees every team's progress, late tasks and last activity, and can open a team read-only, leave comments and download its PDF.

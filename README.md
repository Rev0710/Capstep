# Capstep

A roadmap and progress tracker for IT thesis projects. Built with MongoDB, Express, React and Node.js, and installable from the browser.

| Folder | What is inside |
|---|---|
| `client` | The React app that people see |
| `server` | The API, database models, scoring formula, AI guide and PDF report |
| `brand` | The logo files |

## 1. Run it on your computer

**On Windows:** double-click `setup.bat` once, then double-click `start.bat` whenever you want to open Capstep. To do it by hand, follow the steps below.

You need Node.js 20.19 or newer, and a MongoDB database. The easiest is a free cluster on MongoDB Atlas.

**Start the server**

1. Open a terminal in the `server` folder and run `npm install`.
2. Copy `.env.example` and name the copy `.env`.
3. Fill in `MONGODB_URI` and `JWT_SECRET`. The file shows how to create the secret.
4. Run `npm run dev`.

**Start the app**

1. Open a second terminal in the `client` folder and run `npm install`.
2. Run `npm run dev`, then open http://localhost:5173

**Make yourself an admin**

1. Sign up in the app.
2. In the `server` folder, run `npm run make-admin -- your@email.com`, then refresh the app.

## 2. Put it online

Do it in this order. Never paste passwords, keys or connection strings into code, chat or GitHub. The `.env` file stays out of GitHub, because `.gitignore` already takes care of that.

**Step 1. GitHub: upload the code**

1. On github.com, choose **New repository**. Name it `capstep`, choose **Private**, and leave every box unticked.
2. Copy the two commands GitHub shows under "push an existing repository", and run them in the `Capstep` folder.
3. Refresh the GitHub page. You should see `client`, `server` and `render.yaml`, and **no** `.env` file.

**Step 2. MongoDB Atlas: the online database**

1. Use the same free cluster as on your computer, or create a new one.
2. In **Database Access**, create a user just for the live site. Use a long password with only letters and numbers.
3. Copy the connection string, put in that password, and add `capstep` after `.net/`, like `...mongodb.net/capstep?retryWrites=true`.
4. Keep it ready for step 3. **Network Access** comes after Render, in step 3.

**Step 3. Render: the server**

1. On render.com, sign in with GitHub and choose **New**, then **Blueprint**. Pick your `capstep` repository.
2. Render reads `render.yaml`. When it asks for values, fill in:
   - `MONGODB_URI`: the connection string from step 2
   - `CLIENT_ORIGIN`: type `https://capstep.vercel.app` for now. You fix it in step 5.
   - `AI_API_KEY`: leave it empty for now, or see section 3.
3. Wait until the service says **Live**, then copy its address, such as `https://capstep-api.onrender.com`.
4. In Render, open the service, choose **Connect**, then **Outbound**, and copy the IP addresses. Add each one in Atlas under **Network Access**. If you can't find them, add `0.0.0.0/0` instead, which works because your database password is long and private.
5. Open `https://YOUR-RENDER-ADDRESS/api/health`. It should show `{"ok":true}`.

**Step 4. Vercel: the app**

1. In `client/vercel.json`, replace `YOUR-RENDER-APP` with your Render name, so the line reads like `https://capstep-api.onrender.com/api/:path*`. Save, commit and push.
2. On vercel.com, sign in with GitHub, choose **Add New**, then **Project**, and import `capstep`.
3. Set **Root Directory** to `client`. Leave everything else as it is, and choose **Deploy**.
4. Copy the address Vercel gives you, such as `https://capstep-abc.vercel.app`.

**Step 5. Finish and check**

1. In Render, under **Environment**, set `CLIENT_ORIGIN` to your real Vercel address and save.
2. Open `https://YOUR-VERCEL-ADDRESS/api/health`. It should show `{"ok":true}`.
3. Sign up on the live site, create a project, finish a task and download the PDF.
4. Make yourself admin: in `server/.env` on your computer, put the live `MONGODB_URI`, run `npm run make-admin -- your@gmail.com`, then put your old value back.

The app and the API share one address through `vercel.json`. This keeps the login cookie working in every browser, so do not call the Render address directly from the app.

**Good to know about the free plans**

- Render's free server sleeps after 15 minutes without visitors. The first visit after that can take about a minute, and may show "Capstep is not answering". Wait and refresh. Before a pre-oral demo, open the site a few minutes early.
- Every push to GitHub updates Render and Vercel by themselves.

## 3. Turn on the AI guide

Set these on Render, or in `server/.env` on your computer:

| Setting | Value |
|---|---|
| `AI_PROVIDER` | `claude`, `gemini` or `openai` |
| `AI_API_KEY` | Your key from that provider |
| `AI_MODEL` | A model name from that provider's documentation |
| `AI_DAILY_LIMIT` | AI requests per user per day |

Without a key, everything else still works.

## 4. How the percentage works

- Each phase has a weight. All weights add up to 100.
- Every finished task earns an equal part of its phase weight.
- The points are added and rounded down. The code is in `server/src/lib/progress.js`.
- A phase opens when 80% of the phase before it is finished.
- AI never sets the number. If AI says a task needs a fix, the task stops counting until the student improves it or counts it anyway. The report always shows which one happened.

## 5. Test it

In the `server` folder, set `TEST_MONGODB_URI` to an **empty test database** and run `npm test`. The test deletes everything in that database, so never use your real one.

## 6. Known limits of this version

- New accounts need a Gmail address. To change this rule, edit it in `server/src/routes/auth.js` and `client/src/pages/Entry.jsx`.
- There is no email service yet, so emails are not verified.
- **Forgot password:** the student asks on the Forgot password page. An admin opens **Admin, Users**, creates a one-time code and gives it to them in person or in a private message. The code works once, for 24 hours, and stops after 5 wrong tries. The old password keeps working until the code is used.
- **Design:** the colors are in one place, at the top of `client/src/styles.css`. The animations are in `client/src/motion.js`, use anime.js, and turn off on devices set to reduce motion.
- Screenshots are saved in MongoDB, up to 3 for each task. Move them to file storage if you grow.
- Backups depend on your MongoDB plan. Check yours before real students use the system.
- Teammates see each other's changes when they open the page or come back to the tab, not live while typing.
- Anyone with a join code can join, so share it only with the team. The owner can replace it or turn it off.

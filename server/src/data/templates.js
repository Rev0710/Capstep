// The original roadmaps. After the first start, admins edit them inside the app.
// t(key, title, how, proof): "how" explains the step, "proof" says what to show.
const t = (key, title, how, proof) => ({ key, title, how, proof });
const tool = (part, name, why, learnUrl, only = 'all') => ({ part, name, why, learnUrl, only });

export const WEBSITE_SETUP = 'Create a React project with Vite, start Git and make the first commit.';

const planTasks = [
  t('problem', 'Write the problem statement', 'Describe the problem in one paragraph: who has it, how often it happens and what it costs them. Talk to at least one real person who has the problem.', 'Your paragraph and who you talked to.'),
  t('users', 'Describe your users', 'List each kind of user and what they need to do in the system. Real needs come from interviews, not from guesses.', 'A short list of users and their needs.'),
  t('scope', 'Set the scope and limits', 'Write what the system will do and what it will not do. A clear limit protects you from extra requests during the defense.', 'Your scope and limitation list.'),
  t('requirements', 'List the requirements', 'Write each feature as one sentence: "A user can…". Mark which ones the project cannot work without.', 'The feature list with the most important ones marked.'),
  t('schedule', 'Make a schedule', 'Put every phase on a calendar and count backwards from your defense date. Leave at least two free weeks for problems.', 'A link or screenshot of your schedule.'),
];
const designTasks = [
  t('flow', 'Draw the user flow', 'Draw boxes and arrows that show how a user moves from the first screen to finishing their goal.', 'A picture of the flow.'),
  t('wireframes', 'Sketch the main screens', 'Draw simple boxes for every main screen. Paper is fine. Decide where things go before you decide how they look.', 'Photos or a Figma link.'),
  t('style', 'Choose colors and fonts', 'Pick three colors and use them 60%, 30% and 10%. Pick one or two fonts. Check that text is easy to read on its background.', 'A picture of your colors and fonts.'),
];
const dataDesign = [
  t('data', 'Draw the database diagram', 'List the things you need to save, such as users and orders. Show the fields of each one and how they connect.', 'A picture of the diagram.'),
  t('architecture', 'Draw the system architecture', 'Show the parts of the system and how they talk to each other: the app, the server, the database and any outside service.', 'A picture of the architecture.'),
];
const secureTasks = [
  t('passwords', 'Protect passwords', 'Never save a plain password. Save a hash made with bcrypt or Argon2. Study why a hash cannot be turned back into the password.', 'A screenshot of the database that shows hashes. Hide personal data.'),
  t('inputs', 'Check every input', 'Check all data on the server, even if the form already checks it. Study SQL or NoSQL injection and XSS.', 'A screenshot of a bad input being refused.'),
  t('access', 'Set access rules', 'Decide what each role can see and change. Check the rule on the server for every request.', 'A short table of roles and rights.'),
  t('secrets', 'Hide your secret keys', 'Keep passwords and API keys in environment variables. Make sure they are not in your GitHub history.', 'A screenshot of your .gitignore and example settings file.'),
  t('privacy', 'Respect user privacy', 'Collect only what you need, ask for consent and say how the data is used. In the Philippines, read about the Data Privacy Act, RA 10173.', 'Your consent text or privacy notice.'),
];
const testTasks = [
  t('cases', 'Write test cases', 'For every main feature, write the steps, the expected result and the actual result. Include wrong inputs, not only correct ones.', 'Your test case table.'),
  t('fix', 'Fix what fails', 'Write down each bug, how to repeat it and how you fixed it. Panels like to see this.', 'Your bug list.'),
  t('devices', 'Try it on different devices', 'Test on at least one phone and one computer, and with a slow connection.', 'Screenshots from each device.'),
  t('usertest', 'Let real users try it', 'Give real users a task and watch without helping. Then ask them to answer a System Usability Scale survey.', 'A summary of the results.'),
];
const defend = [
  t('manual', 'Write the user manual', 'Explain each feature with a screenshot, for someone who has never seen the system.', 'A link to the manual.'),
  t('defense', 'Practice your defense', 'Demo the system three times. Prepare for the questions "why this tool?" and "what are its limits?".', 'Your list of questions and answers.'),
];

const phase = (key, title, about, weight, tasks) => ({ key, title, about, weight, tasks });
const make = ({ design = [...designTasks, ...dataDesign], build, secure = secureTasks, test = testTasks, launch }) => [
  phase('plan', 'Plan', 'Know the problem, the users and the limits.', 15, planTasks),
  phase('design', 'Design', 'Decide how it looks and how it is put together.', 15, design),
  phase('build', 'Build', 'Make it work, one feature at a time.', 40, build),
  phase('secure', 'Secure', 'Protect the system and the people who use it.', 10, secure),
  phase('test', 'Test', 'Find the problems before the panel does.', 10, test),
  phase('launch', 'Launch', 'Put it online, explain it and defend it.', 10, [...launch, ...defend]),
];

const editors = [
  tool('Work tools', 'VS Code', 'The editor where you write code.', 'https://code.visualstudio.com/docs'),
  tool('Work tools', 'Git and GitHub', 'Saves every version of your work and lets your team share it.', 'https://docs.github.com/en/get-started'),
];
const webFirst = [
  tool('Learn first', 'HTML, CSS and JavaScript', 'The base of everything else on this list.', 'https://developer.mozilla.org/en-US/docs/Learn_web_development'),
];
export const reactTools = [
  tool('Interface', 'React', 'Builds the screens from reusable parts.', 'https://react.dev/learn'),
  tool('Interface', 'Vite', 'Creates your React project, runs it on your computer and prepares it for launch.', 'https://vite.dev/guide/'),
];
const mernServer = [
  tool('Server', 'Node.js', 'Runs JavaScript on the server.', 'https://nodejs.org/en/learn'),
  tool('Server', 'Express', 'Receives requests and sends answers, such as login and saving data.', 'https://expressjs.com'),
  tool('Database', 'MongoDB', 'Saves your data online, so it survives a broken laptop.', 'https://www.mongodb.com/docs/'),
];
const pwaTools = [
  tool('Install', 'Web app manifest', 'Gives your app a name and icon, and lets people install it from the browser.', 'https://web.dev/learn/pwa', 'installable'),
  tool('Install', 'Service worker', 'Keeps the app opening quickly, even with a weak connection.', 'https://web.dev/learn/pwa', 'installable'),
];

export const templates = [
  {
    type: 'website', order: 1, title: 'Website', about: 'Pages that people read, with little or no login.', example: 'A school website or a tourism guide.', installQuestion: false,
    tools: [...webFirst, ...reactTools, ...editors, tool('Launch', 'Vercel', 'Puts your website online from GitHub.', 'https://vercel.com/docs')],
    phases: make({
      design: [...designTasks, t('content', 'Prepare the content', 'Collect the real text and photos. Ask permission for photos that are not yours.', 'A link to your content folder.')],
      build: [
        t('setup', 'Set up the project', WEBSITE_SETUP, 'A link to the repository.'),
        t('home', 'Build the home page', 'Follow your sketch. A visitor should understand the site in five seconds.', 'A screenshot.'),
        t('pages', 'Build the other pages', 'Reuse the same header, footer and styles on every page.', 'Screenshots of the pages.'),
        t('responsive', 'Make it fit every screen', 'Check phone, tablet and laptop sizes.', 'Screenshots of each size.'),
        t('a11y', 'Make it accessible', 'Add alt text, labels and good contrast. Use the site with only a keyboard.', 'Your Lighthouse accessibility result.'),
      ],
      secure: [secureTasks[1], secureTasks[3], secureTasks[4]],
      launch: [t('deploy', 'Put it online', 'Connect GitHub to a host such as Vercel. Check every link after you publish.', 'The live link.')],
    }),
  },
  {
    type: 'webapp', order: 2, title: 'Web application', about: 'Users log in and do work in the browser.', example: 'A clinic booking or inventory system.', installQuestion: true,
    tools: [...webFirst, ...reactTools, ...mernServer, ...pwaTools, tool('Testing', 'Postman', 'Sends test requests to your server without a screen.', 'https://learning.postman.com'), ...editors, tool('Launch', 'Vercel', 'Hosts the React app.', 'https://vercel.com/docs'), tool('Launch', 'Render', 'Hosts the Node.js server.', 'https://render.com/docs')],
    phases: make({
      build: [
        t('setup', 'Set up the project', 'Create the app with Vite and React in one folder, and the server in another. Make the first commit.', 'A link to the repository.'),
        t('server', 'Build the server and database', 'Create the first route, connect the database and save one record.', 'A Postman screenshot.'),
        t('login', 'Build sign up and login', 'Users can create an account, log in and log out. Study how sessions work.', 'Screenshots of each screen.'),
        t('core', 'Build the main feature', 'Pick the one feature that solves the problem. Finish it before you start another.', 'A screenshot or short video link.'),
        t('others', 'Build the other features', 'Go down your requirements list in order. Commit after each one.', 'Your list with finished features marked.'),
        t('states', 'Handle empty, loading and error screens', 'Show a helpful message when there is no data, when it is loading and when something fails.', 'Screenshots of the three states.'),
      ],
      launch: [t('deploy', 'Put it online', 'Deploy the server first, then the app. Set the environment variables on the host.', 'The live link.')],
    }),
  },
  {
    type: 'mobile', order: 3, title: 'Mobile application', about: 'An app people install on Android or iOS.', example: 'A commuter guide or attendance app.', installQuestion: false,
    tools: [tool('Learn first', 'JavaScript', 'The language of React Native. Choose Dart if you prefer Flutter.', 'https://developer.mozilla.org/en-US/docs/Learn_web_development'), tool('Interface', 'React Native with Expo', 'One codebase for Android and iOS.', 'https://docs.expo.dev'), tool('Another choice', 'Flutter', 'Also makes Android and iOS apps, using the Dart language.', 'https://docs.flutter.dev'), ...mernServer, ...editors, tool('Testing', 'Android Studio emulator', 'Tests your app without a real phone.', 'https://developer.android.com/studio')],
    phases: make({
      build: [
        t('setup', 'Set up the project', 'Create the app and run it on your own phone.', 'A photo or screenshot.'),
        t('nav', 'Build the screens and navigation', 'Build every main screen with sample data first.', 'Screenshots.'),
        t('server', 'Connect the server and database', 'Save and load real data. Show a message when there is no internet.', 'A screenshot with real data.'),
        t('core', 'Build the main feature', 'Pick the one feature that solves the problem. Finish it before you start another.', 'A screenshot or short video link.'),
        t('device', 'Add phone features you need', 'Ask for camera, location or notifications only when the user needs them.', 'A screenshot of the permission message.'),
      ],
      launch: [t('release', 'Make a release version', 'Create an installable file and test it on a clean phone. Read the store rules if you will publish it.', 'A photo of the installed app.')],
    }),
  },
  {
    type: 'desktop', order: 4, title: 'Desktop application', about: 'Software installed on Windows, macOS or Linux.', example: 'A point of sale or library system.', installQuestion: false,
    tools: [tool('Learn first', 'C# or JavaScript', 'C# fits Windows apps. JavaScript fits Electron.', 'https://learn.microsoft.com/dotnet/csharp/'), tool('Interface', '.NET', 'A good choice when your users only have Windows.', 'https://learn.microsoft.com/dotnet/desktop/'), tool('Another choice', 'Electron', 'Makes desktop apps for Windows, macOS and Linux with web skills.', 'https://www.electronjs.org/docs/latest/'), tool('Database', 'SQLite', 'A small database that lives in one file on the computer.', 'https://www.sqlite.org/docs.html'), ...editors],
    phases: make({
      build: [
        t('setup', 'Set up the project', 'Create the project and run an empty window.', 'A screenshot.'),
        t('db', 'Connect the database', 'Save and load one record.', 'A screenshot.'),
        t('core', 'Build the main feature', 'Pick the one feature that solves the problem. Finish it before you start another.', 'A screenshot or short video link.'),
        t('others', 'Build the other features', 'Go down your requirements list in order. Commit after each one.', 'Your list with finished features marked.'),
        t('backup', 'Add backup and restore', 'Let the user save a copy of the data and bring it back.', 'A screenshot of a restored backup.'),
      ],
      launch: [t('installer', 'Make the installer', 'Create an installer and test it on a computer that has never had your app.', 'A screenshot of the installed app.')],
    }),
  },
  {
    type: 'prototype', order: 5, title: 'Prototype', about: 'A clickable model that tests an idea before coding.', example: 'A tested design for a queue app.', installQuestion: false,
    tools: [tool('Learn first', 'Design basics', 'Layout, contrast and spacing matter more than the software.', 'https://www.nngroup.com/articles/ten-usability-heuristics/'), tool('Interface', 'Figma', 'Draws the screens and links them, so people can click through.', 'https://help.figma.com'), tool('Work tools', 'Paper and pencil', 'The fastest way to try ten ideas.', 'https://www.nngroup.com/articles/paper-prototyping/')],
    phases: make({
      design: [...designTasks, t('components', 'Make reusable parts', 'Create your buttons, inputs and cards once, then reuse them.', 'A link or screenshot.')],
      build: [
        t('lofi', 'Build a simple version', 'Link plain gray screens so people can click from start to finish.', 'A link to the prototype.'),
        t('quicktest', 'Test the simple version', 'Watch three people use it. Write down where they stop or get lost.', 'Your notes.'),
        t('hifi', 'Build the detailed version', 'Add real words, colors and images after the flow works.', 'A link to the prototype.'),
        t('cases', 'Show the special cases', 'Add screens for empty lists, errors and success.', 'Screenshots.'),
      ],
      secure: [t('consent', 'Ask testers for consent', 'Tell testers what you will record and why. Let them say no. Minors need consent from a parent.', 'Your consent form.'), t('names', 'Protect tester data', 'Use codes such as "Tester 1" instead of real names.', 'A sample of your notes with codes.'), secureTasks[4]],
      test: [t('script', 'Write the test script', 'Write the tasks you will ask testers to do. Do not give hints in the wording.', 'Your script.'), t('sessions', 'Run the test sessions', 'Test with at least five people from your real users.', 'Your results table.'), t('sus', 'Measure usability', 'Use the System Usability Scale survey and compute the score.', 'Your score and how you computed it.'), t('improve', 'Improve and test again', 'Fix the biggest problems and test the changes.', 'Before and after screenshots.')],
      launch: [t('handoff', 'Prepare the handoff', 'Write notes that a developer could follow to build it.', 'A link to the notes.')],
    }),
  },
  {
    type: 'other', order: 6, title: 'Other IT project', about: 'Games, IoT, networks, data or anything else in IT.', example: 'A smart plant monitor or a small game.', installQuestion: false,
    tools: [tool('Learn first', 'Python', 'A friendly first language for data, automation and devices.', 'https://docs.python.org/3/tutorial/'), tool('For devices', 'Arduino', 'Reads sensors and controls lights or motors.', 'https://docs.arduino.cc'), tool('For games', 'Godot', 'A free engine for 2D and 3D games.', 'https://docs.godotengine.org'), ...editors],
    phases: make({
      build: [
        t('setup', 'Set up your tools', 'Install everything and run the smallest example that works.', 'A photo or screenshot.'),
        t('proof', 'Build a proof of concept', 'Test the riskiest part first. If it fails, you still have time to change it.', 'A photo, screenshot or video link.'),
        t('core', 'Build the main feature', 'Finish the one part that solves the problem.', 'A photo, screenshot or video link.'),
        t('others', 'Build the other parts', 'Add one part at a time and test after each one.', 'Your list with finished parts marked.'),
      ],
      launch: [t('demo', 'Prepare the demo', 'Set it up in a new place, as you will on defense day. Prepare a video in case something fails.', 'A photo or video link.')],
    }),
  },
];

export const methods = [
  { key: 'agile', title: 'Agile (Scrum)', about: 'Work in short sprints and show a working result after each one.', when: 'Your adviser or client gives feedback often.' },
  { key: 'waterfall', title: 'Waterfall', about: 'Finish one phase before the next one starts.', when: 'The requirements are fixed and approved early.' },
  { key: 'kanban', title: 'Kanban', about: 'Move tasks across a board, a few at a time.', when: 'You work alone or in a very small team.' },
  { key: 'prototyping', title: 'Prototyping', about: 'Build a rough version, test it and improve it.', when: 'Users cannot explain what they need yet.' },
  { key: 'vmodel', title: 'V-Model', about: 'Every design phase has a matching test phase.', when: 'Correctness and documents matter most.' },
  { key: 'spiral', title: 'Spiral', about: 'Repeat cycles that deal with the biggest risk first.', when: 'The project is large or technically risky.' },
];

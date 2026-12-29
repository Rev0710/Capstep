// Suggested tools and languages for each kind of project, in the order a beginner should learn them.
// icon: a Simple Icons name, or "x-..." for tools whose makers do not allow their logo there (the app draws a plain badge).
// The Tools page reads this list live, so every project, old or new, sees the latest version.
const tool = (part, name, icon, why, learnUrl, only = 'all') => ({ part, name, icon, why, learnUrl, only });

const html = tool('Learn first', 'HTML', 'html5', 'The structure of every web page: headings, text, forms and buttons.', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content');
const css = tool('Learn first', 'CSS', 'css', 'Colors, spacing and layout, so it looks right on phones and laptops.', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics');
const js = tool('Learn first', 'JavaScript', 'javascript', 'Makes pages do things. React and Node.js are both JavaScript.', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting');

const figma = tool('Design', 'Figma', 'figma', 'Draws your screens and links them, so your adviser can click through before you code.', 'https://help.figma.com');
const drawio = tool('Design', 'draw.io', 'diagramsdotnet', 'Free tool for the ERD, use case diagram, DFD and architecture.', 'https://www.drawio.com/doc/');

const react = tool('Interface', 'React', 'react', 'Builds the screens from reusable parts.', 'https://react.dev/learn');
const vite = tool('Interface', 'Vite', 'vite', 'Creates your React project, runs it on your computer and prepares it for launch.', 'https://vite.dev/guide/');
const tailwind = tool('Interface', 'Tailwind CSS', 'tailwindcss', 'Optional. Styles your screens quickly with ready-made classes.', 'https://tailwindcss.com/docs');

const node = tool('Server', 'Node.js', 'nodedotjs', 'Runs JavaScript on the server.', 'https://nodejs.org/en/learn');
const express = tool('Server', 'Express', 'express', 'Receives requests and sends answers, such as login and saving data.', 'https://expressjs.com');
const mongodb = tool('Database', 'MongoDB Atlas', 'mongodb', 'Saves your data online, so it survives a broken laptop. The free plan is enough for a capstone.', 'https://www.mongodb.com/docs/atlas/getting-started/');

const vscode = tool('Work tools', 'VS Code', 'x-vscode', 'The editor where you write code.', 'https://code.visualstudio.com/docs');
const git = tool('Work tools', 'Git', 'git', 'Saves every version of your work, so you can undo mistakes.', 'https://git-scm.com/book/en/v2/Getting-Started-About-Version-Control');
const github = tool('Work tools', 'GitHub', 'github', 'Keeps your code online and lets your team work on it together.', 'https://docs.github.com/en/get-started');
const work = [vscode, git, github];

export const toolLists = {
  website: [
    html, css, js, figma, react, vite, tailwind, ...work,
    tool('Testing', 'Lighthouse', 'lighthouse', 'Built into Chrome. Checks speed, accessibility and search results.', 'https://developer.chrome.com/docs/lighthouse/overview'),
    tool('Launch', 'Vercel', 'vercel', 'Puts your website online from GitHub, for free.', 'https://vercel.com/docs'),
  ],
  webapp: [
    html, css, js, figma, drawio, react, vite, tailwind, node, express, mongodb,
    tool('Install', 'Progressive Web App', 'pwa', 'A web app manifest and a service worker let people install your app and open it quickly.', 'https://web.dev/learn/pwa', 'installable'),
    tool('Testing', 'Postman', 'postman', 'Sends test requests to your server without a screen.', 'https://learning.postman.com'),
    tool('Testing', 'Vitest', 'vitest', 'Runs automatic tests, so a new feature does not quietly break an old one.', 'https://vitest.dev/guide/'),
    ...work,
    tool('Launch', 'Vercel', 'vercel', 'Hosts the React app.', 'https://vercel.com/docs'),
    tool('Launch', 'Render', 'render', 'Hosts the Node.js server.', 'https://render.com/docs'),
  ],
  mobile: [
    js, figma, drawio,
    tool('Interface', 'React Native with Expo', 'expo', 'One codebase for Android and iOS, written in JavaScript.', 'https://docs.expo.dev'),
    tool('Another choice', 'Flutter', 'flutter', 'Also makes Android and iOS apps, using the Dart language.', 'https://docs.flutter.dev'),
    tool('Database', 'Firebase', 'firebase', 'Login, database and file storage without writing your own server.', 'https://firebase.google.com/docs'),
    tool('Another choice', 'Node.js and MongoDB', 'nodedotjs', 'Your own server, like a web app. More work, but you control everything.', 'https://nodejs.org/en/learn'),
    tool('Testing', 'Expo Go', 'expo', 'Runs your app on your own phone while you code.', 'https://docs.expo.dev/get-started/expo-go/'),
    tool('Testing', 'Android Studio emulator', 'androidstudio', 'Tests your app on a pretend phone on your laptop.', 'https://developer.android.com/studio/run/emulator'),
    tool('Testing', 'Jest', 'jest', 'Runs automatic tests for your app code. Expo sets it up for you.', 'https://docs.expo.dev/develop/unit-testing/'),
    ...work,
    tool('Launch', 'EAS Build', 'expo', 'Makes the installable Android or iOS file without a Mac or Android Studio.', 'https://docs.expo.dev/build/introduction/'),
    tool('Launch', 'Google Play Console', 'googleplay', 'Optional. Publishes your Android app to the Play Store.', 'https://support.google.com/googleplay/android-developer/answer/9859152'),
  ],
  desktop: [
    tool('Learn first', 'C#', 'x-csharp', 'The main language for Windows apps with .NET.', 'https://learn.microsoft.com/dotnet/csharp/'),
    figma, drawio,
    tool('Interface', '.NET (WinForms or WPF)', 'dotnet', 'For Windows users. WinForms is quicker to learn; WPF gives you more control over the look.', 'https://learn.microsoft.com/dotnet/desktop/'),
    tool('Another choice', 'Electron', 'electron', 'Desktop apps for Windows, macOS and Linux using HTML, CSS and JavaScript.', 'https://www.electronjs.org/docs/latest/'),
    tool('Database', 'SQLite', 'sqlite', 'A small database that lives in one file on the computer.', 'https://www.sqlite.org/docs.html'),
    tool('Another choice', 'MySQL', 'mysql', 'For many computers sharing one database over a network.', 'https://dev.mysql.com/doc/'),
    tool('Testing', 'xUnit', 'x-test', 'Runs automatic tests for C# code. With Electron, use Vitest instead.', 'https://xunit.net/docs/getting-started/v3/getting-started'),
    tool('Work tools', 'Visual Studio', 'x-visualstudio', 'The editor for C# and .NET. The Community edition is free for students.', 'https://learn.microsoft.com/visualstudio/get-started/'),
    vscode, git, github,
    tool('Launch', 'Inno Setup', 'x-installer', 'Makes a Windows installer (setup.exe) for a .NET app. With Electron, use Electron Forge.', 'https://jrsoftware.org/ishelp/'),
  ],
  prototype: [
    tool('Learn first', 'Design basics', 'x-design', 'Layout, contrast and spacing matter more than the software.', 'https://www.nngroup.com/articles/ten-usability-heuristics/'),
    tool('Sketch ideas', 'Paper and pencil', 'x-pencil', 'The fastest way to try ten ideas.', 'https://www.nngroup.com/articles/paper-prototyping/'),
    tool('Sketch ideas', 'Miro', 'miro', 'An online whiteboard for user flows and brainstorming with your team.', 'https://help.miro.com'),
    tool('Design', 'Figma', 'figma', 'Draws the screens and links them, so people can click through.', 'https://help.figma.com'),
    tool('Testing', 'Maze', 'maze', 'Lets real users try your Figma prototype and shows where they get stuck.', 'https://help.maze.co'),
    tool('Present', 'Canva', 'x-canva', 'Makes your slides and posters for the defense.', 'https://www.canva.com/designschool/'),
    tool('Present', 'Google Drive', 'googledrive', 'Keeps your files, recordings and test results in one shared place.', 'https://support.google.com/drive'),
  ],
  other: [
    tool('Learn first', 'Python', 'python', 'A friendly first language for data, automation and devices.', 'https://docs.python.org/3/tutorial/'),
    tool('For devices', 'Arduino', 'arduino', 'Reads sensors and controls lights or motors.', 'https://docs.arduino.cc'),
    tool('For devices', 'Raspberry Pi', 'raspberrypi', 'A small computer for bigger IoT projects, cameras or a local server.', 'https://www.raspberrypi.com/documentation/'),
    tool('For games', 'Godot', 'godotengine', 'A free engine for 2D and 3D games.', 'https://docs.godotengine.org'),
    tool('For games', 'Blender', 'blender', 'Makes 3D models and animations for games.', 'https://docs.blender.org/manual/en/latest/'),
    tool('For data', 'Jupyter', 'jupyter', 'Notebooks for trying data ideas step by step, with charts.', 'https://docs.jupyter.org'),
    tool('For data', 'pandas', 'pandas', 'Cleans and analyzes tables of data in Python.', 'https://pandas.pydata.org/docs/getting_started/'),
    ...work,
  ],
};

// The tools for one project. Tools marked "installable" only show for installable web apps.
export function toolsFor(type, installable) {
  return (toolLists[type] || toolLists.other)
    .filter((t) => t.only === 'all' || (t.only === 'installable' && installable))
    .map(({ part, name, icon, why, learnUrl }) => ({ part, name, icon, why, learnUrl }));
}

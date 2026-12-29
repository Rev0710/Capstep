import {
  siHtml5, siCss, siJavascript, siFigma, siDiagramsdotnet, siReact, siVite, siTailwindcss, siNodedotjs, siExpress, siMongodb,
  siGit, siGithub, siLighthouse, siVercel, siPwa, siPostman, siVitest, siRender, siExpo, siFlutter, siFirebase, siAndroidstudio,
  siJest, siGoogleplay, siDotnet, siElectron, siSqlite, siMysql, siMiro, siMaze, siGoogledrive, siPython, siArduino,
  siRaspberrypi, siGodotengine, siBlender, siJupyter, siPandas,
} from 'simple-icons';

// Official logos from Simple Icons (free to use), stored in the app so they also work offline.
const logos = Object.fromEntries([
  siHtml5, siCss, siJavascript, siFigma, siDiagramsdotnet, siReact, siVite, siTailwindcss, siNodedotjs, siExpress, siMongodb,
  siGit, siGithub, siLighthouse, siVercel, siPwa, siPostman, siVitest, siRender, siExpo, siFlutter, siFirebase, siAndroidstudio,
  siJest, siGoogleplay, siDotnet, siElectron, siSqlite, siMysql, siMiro, siMaze, siGoogledrive, siPython, siArduino,
  siRaspberrypi, siGodotengine, siBlender, siJupyter, siPandas,
].map((i) => [i.slug, { color: `#${i.hex}`, path: i.path }]));

// Some makers do not allow their logo in Simple Icons. These get a plain badge in their brand color.
const badges = {
  'x-vscode': { color: '#007ACC', stroke: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16' },
  'x-visualstudio': { color: '#5C2D91', stroke: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16' },
  'x-csharp': { color: '#68217A', text: 'C#' },
  'x-canva': { color: '#00C4CC', text: 'Ca' },
  'x-test': { color: '#2F855A', stroke: 'M4 12l5 5L20 6' },
  'x-installer': { color: '#2B6CB0', stroke: 'M12 3v12M7 10l5 5 5-5M4 19h16' },
  'x-design': { color: '#E8557A', stroke: 'M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.5-1.6 0-1.2-1-1.4-1-2.4 0-.9.7-1.5 1.6-1.5H16a5 5 0 0 0 5-5c0-4.1-4-7.5-9-7.5zM7.5 11h.01M10 7.5h.01M15 7.5h.01' },
  'x-pencil': { color: '#D97706', stroke: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3' },
};

// Very light logos (JavaScript yellow, Vitest green) are shown on a dark tile so they stay readable.
const light = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255];
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
};

export default function ToolIcon({ icon, name, size = 30 }) {
  const logo = logos[icon];
  const badge = badges[icon];
  const color = logo?.color || badge?.color || '#5b6b7f';
  const dark = light(color);
  return (
    <span className={`tool-icon${dark ? ' on-dark' : ''}`} style={{ '--brand-tint': `${color}1a`, '--brand-color': color }} aria-hidden="true">
      {logo ? <svg viewBox="0 0 24 24" width={size} height={size} fill={color}><path d={logo.path} /></svg>
        : badge?.stroke ? <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={badge.stroke} /></svg>
            : <b style={{ color }}>{badge?.text || name.replace(/[^A-Za-z0-9]/g, '').slice(0, 2)}</b>}
    </span>
  );
}

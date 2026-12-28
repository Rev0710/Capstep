// The kinds of technical problem a student can report. Grouped so the form is easy to scan.
export const issueGroups = [
  { title: 'Account and login', types: [
    ['forgot_password', 'I forgot my password'],
    ['login', 'I cannot log in'],
    ['change_email', 'I want to change my email'],
    ['change_name', 'I want to change my name'],
  ] },
  { title: 'Projects and team', types: [
    ['join_team', 'I cannot join a team'],
    ['teammate', 'A problem with a teammate’s access'],
    ['project_data', 'My project data looks wrong'],
  ] },
  { title: 'Upload and report', types: [
    ['upload', 'A screenshot will not upload'],
    ['download', 'The PDF or Excel download fails'],
  ] },
  { title: 'Bug or other', types: [
    ['bug', 'Something looks broken'],
    ['slow', 'The app is slow'],
    ['other', 'Something else'],
  ] },
].map((g) => ({ title: g.title, types: g.types.map(([key, label]) => ({ key, label })) }));

export const issueTypes = issueGroups.flatMap((g) => g.types.map((t) => ({ ...t, group: g.title })));
export const issueLabel = (key) => issueTypes.find((t) => t.key === key)?.label || 'Something else';
export const reportStatuses = ['open', 'in_progress', 'resolved'];

import mongoose from 'mongoose';
const { Schema, model } = mongoose;

const userSchema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['user', 'instructor', 'admin'], default: 'user' },
    expertise: { type: String, default: '' }, // see data/expertise.js
    // Profile picture: a small square JPG made in the browser. avatarAt changes the picture's address, so browsers fetch the new one.
    avatar: { type: Buffer, select: false },
    avatarAt: Date,
    active: { type: Boolean, default: true },
    // Goes up when the password changes, which signs out every other device.
    tokenVersion: { type: Number, default: 0 },
    // Wrong passwords in a row. After MAX_TRIES the account waits until lockedUntil.
    failedLogins: { type: Number, default: 0 },
    // Two-step login with an authenticator app. Required for admins.
    twoFactorOn: { type: Boolean, default: false },
    twoFactorSecret: { type: String, select: false },
    twoFactorPending: { type: String, select: false }, // shown during setup, saved only after a correct code
    twoFactorLastStep: { type: Number, default: -1 }, // a code can be used only once
    backupCodes: { type: [String], select: false }, // hashed, each works once
    lockedUntil: Date,
    consentAt: Date,
    // Email check at sign-up. Accounts from before it existed count as checked.
    emailVerified: { type: Boolean, default: true },
    verifyTokenHash: { type: String, select: false },
    verifyExpires: Date,
    // Forgot password: the student asks, an admin creates a one-time code, the student uses it.
    resetRequestedAt: Date,
    resetCodeHash: { type: String, select: false },
    resetCodeExpires: Date,
    resetTries: { type: Number, default: 0 },
    // Last time the app talked to the server, at most every 10 minutes. For the admin's active-user numbers.
    lastSeenAt: Date,
    // Announcements older than this count as read in the bell.
    announcementsReadAt: Date,
    // Guided tours this person finished or skipped, so they show only once on every device.
    tours: { type: [String], default: [] },
  },
  { timestamps: true },
);

// A roadmap template. Admins edit these. New projects copy them.
const taskFields = { key: String, title: String, how: String, proof: String };
const phaseFields = { key: String, title: String, about: String, weight: Number };
const templateSchema = new Schema(
  {
    type: { type: String, unique: true, required: true },
    title: String,
    about: String,
    example: String,
    order: Number,
    installQuestion: { type: Boolean, default: false },
    upgrades: { type: [String], default: [] }, // one-time updates already applied, so they never run twice
    phases: [new Schema({ ...phaseFields, tasks: [new Schema(taskFields, { _id: false })] }, { _id: false })],
    tools: [
      new Schema(
        { part: String, name: String, why: String, learnUrl: String, only: { type: String, enum: ['all', 'installable', 'browser'], default: 'all' } },
        { _id: false },
      ),
    ],
  },
  { timestamps: true },
);

const projectTask = new Schema({
  ...taskFields,
  phaseKey: String,
  status: { type: String, enum: ['todo', 'done', 'needs_fix'], default: 'todo' },
  note: { type: String, default: '' },
  links: [String],
  images: [{ type: Schema.Types.ObjectId, ref: 'Image' }],
  completedAt: Date,
  completedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  // Tasks the leader added to a phase. Only these can be renamed or deleted.
  custom: { type: Boolean, default: false },
  // The leader can give each task to one person, with a due date (YYYY-MM-DD).
  assignee: { type: Schema.Types.ObjectId, ref: 'User' },
  dueDate: { type: String, default: '' },
  // Optional first day of work, for the timeline. Empty means the task only has a due date.
  startDate: { type: String, default: '' },
  // Goes up with every change, so teammates cannot overwrite each other by accident.
  rev: { type: Number, default: 0 },
  // What the AI guide said, and whether the student counted the task anyway.
  review: { verdict: String, feedback: String, question: String, study: [String], at: Date },
  countedAnyway: { type: Boolean, default: false },
});

// The defense: when and where, the panel, the score sheet (rubric) and each panelist's scores.
// In a class section the instructor sets the schedule; the leader can only propose one.
const defenseSlot = { date: { type: String, default: '' }, time: { type: String, default: '' }, room: { type: String, default: '' }, panel: [String] };
const defenseSchema = new Schema(
  {
    ...defenseSlot,
    setBy: { type: String, default: '' }, // leader or instructor
    proposal: new Schema({ ...defenseSlot, at: Date }, { _id: false }),
    rubric: [new Schema({ title: String, points: Number })],
    // Typed in by the leader from the paper sheets. scores follow the rubric order.
    sheets: [new Schema({ panelist: String, scores: [Number], verdict: { type: String, enum: ['passed', 'revisions', 'redefense'] }, revisions: [String], added: { type: Number, default: 0 }, at: Date })],
  },
  { _id: false },
);

// Thesis chapters: each one moves Draft → Review → Revise → Approved. Every submission keeps its document link as a version.
export const STANDARD_CHAPTERS = ['Introduction', 'Review of Related Literature', 'Methodology', 'Results and Discussion', 'Summary, Conclusion and Recommendations'];
const chapterSchema = new Schema({
  title: { type: String, required: true },
  status: { type: String, enum: ['draft', 'review', 'revise', 'approved'], default: 'draft' },
  due: { type: String, default: '' }, // YYYY-MM-DD
  link: { type: String, default: '' }, // the newest document link
  versions: [new Schema({ v: Number, link: String, note: { type: String, default: '' }, by: { type: Schema.Types.ObjectId, ref: 'User' }, at: Date }, { _id: false })],
  review: new Schema({ state: { type: String, enum: ['approved', 'revise'] }, by: String, note: { type: String, default: '' }, at: Date }, { _id: false }),
});

const projectSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Teammates who joined with the code. The owner is not in this list.
    members: [new Schema({ user: { type: Schema.Types.ObjectId, ref: 'User' }, joinedAt: Date, role: { type: String, default: '' } }, { _id: false })],
    // The owner is the team leader. Their role in the team, such as Project Manager.
    ownerRole: { type: String, default: '' },
    joinCode: { type: String, default: '', index: true },
    // A secret link the leader sends the adviser. Anyone with it can read the project and comment, nothing else.
    adviserToken: { type: String, default: '', index: true },
    // The class section the leader joined with the instructor's code.
    section: { type: Schema.Types.ObjectId, ref: 'Section', index: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    type: { type: String, required: true },
    typeTitle: String,
    installable: { type: Boolean, default: false },
    method: { type: String, default: 'agile' },
    team: [String],
    adviser: { type: String, default: '' },
    school: { type: String, default: '' },
    preOralDate: { type: String, default: '' },
    panelSummary: { type: String, default: '' },
    defense: { type: defenseSchema, default: () => ({}) },
    phases: [new Schema(phaseFields, { _id: false })],
    tasks: [projectTask],
    chapters: { type: [chapterSchema], default: () => STANDARD_CHAPTERS.map((title) => ({ title })) },
    tools: [new Schema({ part: String, name: String, why: String, learnUrl: String }, { _id: false })],
  },
  { timestamps: true },
);

const logSchema = new Schema(
  {
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    date: { type: String, required: true }, // YYYY-MM-DD in the student's own time zone
    done: { type: String, required: true },
    problem: { type: String, default: '' },
    next: { type: String, default: '' },
    hours: { type: Number, default: 0 },
    task: { type: Schema.Types.ObjectId },
  },
  { timestamps: true },
);

const imageSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    mime: String,
    data: Buffer,
  },
  { timestamps: true },
);

// A technical problem a student sends to the admins, with up to 3 screenshots.
const issueReportSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, required: true },
    subject: { type: String, required: true },
    details: { type: String, required: true },
    page: { type: String, default: '' },
    images: [{ type: Schema.Types.ObjectId, ref: 'ReportImage' }],
    status: { type: String, enum: ['open', 'in_progress', 'resolved'], default: 'open', index: true },
    reply: { type: String, default: '' },
    repliedBy: { type: String, default: '' },
    repliedAt: Date,
    replySeen: { type: Boolean, default: true },
  },
  { timestamps: true },
);

const reportImageSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    report: { type: Schema.Types.ObjectId, ref: 'IssueReport', required: true, index: true },
    mime: String,
    data: Buffer,
  },
  { timestamps: true },
);

const aiUsageSchema = new Schema({ user: { type: Schema.Types.ObjectId, required: true }, day: String, count: { type: Number, default: 0 } });
aiUsageSchema.index({ user: 1, day: 1 }, { unique: true });

projectSchema.index({ 'members.user': 1 });

// A comment on one task, from the adviser (by name, through the secret link) or from a team member.
const commentSchema = new Schema(
  {
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    task: { type: Schema.Types.ObjectId, required: true },
    author: { type: Schema.Types.ObjectId, ref: 'User' },
    adviserName: { type: String, default: '' },
    fromAdviser: { type: Boolean, default: false },
    text: { type: String, required: true },
  },
  { timestamps: true },
);

// What admins changed, for accountability. The app only adds entries; nobody can edit or delete them here.
const adminLogSchema = new Schema(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User' },
    actorName: String, // kept, so the entry still reads well if the account is deleted
    action: { type: String, required: true },
    target: { type: String, default: '' },
    details: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
adminLogSchema.index({ createdAt: -1 });

// What happened in a project, in order: tasks, team, defense, logs and files. Kept for the life of the project.
const activitySchema = new Schema(
  {
    project: { type: Schema.Types.ObjectId, required: true },
    actor: { type: Schema.Types.ObjectId, ref: 'User' },
    actorName: String, // kept, so the entry still reads well if the account is deleted
    kind: { type: String, enum: ['task', 'team', 'defense', 'files', 'chapters'], required: true },
    action: { type: String, required: true },
    task: Schema.Types.ObjectId,
    data: { type: Schema.Types.Mixed, default: {} }, // the words that fill the sentence, such as the task title
    undo: Schema.Types.Mixed, // how the task was before, for a quick undo
    undone: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
);
activitySchema.index({ project: 1, createdAt: -1 });
activitySchema.index({ actor: 1, createdAt: -1 });
export const Activity = model('Activity', activitySchema);

export const User = model('User', userSchema);
export const AdminLog = model('AdminLog', adminLogSchema);

// A class, such as "BSIT 4A". Its instructor sees the progress of every team that joins with the code.
const sectionSchema = new Schema(
  {
    name: { type: String, required: true },
    instructor: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    code: { type: String, required: true, unique: true },
  },
  { timestamps: true },
);
export const Section = model('Section', sectionSchema);

// Team chat. A message has text, a picture, or a linked task (or text with a task).
const messageSchema = new Schema(
  {
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, default: '' },
    image: { type: Schema.Types.ObjectId, ref: 'Image' },
    task: Schema.Types.ObjectId,
    editedAt: Date, // shown as "edited"
    deletedAt: Date, // an empty marker kept for a week, so open chats remove the message
    changedAt: Date, // last edit or delete, for the regular check
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
messageSchema.index({ project: 1, _id: -1 });
messageSchema.index({ project: 1, changedAt: 1 }, { sparse: true });
export const Message = model('Message', messageSchema);
// The newest message each person has seen, for the unread count.
// last: the newest message they saw with the chat open. delivered: the newest one their app received.
const chatSeenSchema = new Schema({ project: { type: Schema.Types.ObjectId, required: true }, user: { type: Schema.Types.ObjectId, required: true }, last: Schema.Types.ObjectId, delivered: Schema.Types.ObjectId });
chatSeenSchema.index({ project: 1, user: 1 }, { unique: true });
export const ChatSeen = model('ChatSeen', chatSeenSchema);

// The bell: tasks given to you, your tasks due soon or late, and comments on your tasks. Chat is counted live, not stored.
const noticeSchema = new Schema({
  user: { type: Schema.Types.ObjectId, required: true },
  project: { type: Schema.Types.ObjectId, required: true },
  task: Schema.Types.ObjectId,
  kind: { type: String, enum: ['assigned', 'due', 'late', 'comment', 'defense', 'recommendation', 'chapter'], required: true },
  by: { type: String, default: '' }, // who did it
  text: { type: String, default: '' }, // a short part of the comment, or the due date
  count: { type: Number, default: 1 }, // comments on the same task are grouped until read
  key: String, // stops the same due or late reminder twice
  read: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now, expires: 60 * 86_400 }, // kept for 60 days
});
noticeSchema.index({ user: 1, createdAt: -1 });
noticeSchema.index({ user: 1, key: 1 }, { unique: true, partialFilterExpression: { key: { $type: 'string' } } });
export const Notice = model('Notice', noticeSchema);

// A browser or phone that turned on push notifications. One person can have several devices.
const pushSubSchema = new Schema({
  user: { type: Schema.Types.ObjectId, required: true, index: true },
  endpoint: { type: String, required: true, unique: true },
  keys: { p256dh: { type: String, required: true }, auth: { type: String, required: true } },
  device: { type: String, default: '' }, // a short name, such as "Chrome on Android"
  createdAt: { type: Date, default: Date.now },
});
export const PushSub = model('PushSub', pushSubSchema);

// A notice from an admin to everyone, or only to students or instructors. It shows in the bell for 30 days.
const announcementSchema = new Schema(
  {
    title: { type: String, required: true },
    body: { type: String, default: '' },
    audience: { type: String, enum: ['all', 'user', 'instructor'], default: 'all' },
    by: { type: String, default: '' },
    pushed: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
announcementSchema.index({ createdAt: -1 });
export const Announcement = model('Announcement', announcementSchema);
export const Comment = model('Comment', commentSchema);
export const Template = model('Template', templateSchema);
export const Project = model('Project', projectSchema);
export const Log = model('Log', logSchema);
export const Image = model('Image', imageSchema);
export const AiUsage = model('AiUsage', aiUsageSchema);
export const IssueReport = model('IssueReport', issueReportSchema);
export const ReportImage = model('ReportImage', reportImageSchema);

// Panel recommendations after a defense. Any teammate can upload photos of the panel's paper sheet
// and list what has to change; each item is marked implemented with a comment, and the instructor can confirm it.
const recSheetSchema = new Schema(
  {
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    by: { type: Schema.Types.ObjectId, ref: 'User' },
    image: { type: Schema.Types.ObjectId, ref: 'Image', required: true },
    note: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
export const RecSheet = model('RecSheet', recSheetSchema);

const recommendationSchema = new Schema(
  {
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    by: { type: Schema.Types.ObjectId, ref: 'User' },
    text: { type: String, required: true },
    panelist: { type: String, default: '' },
    assignee: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    status: { type: String, enum: ['open', 'done'], default: 'open' },
    doneBy: { type: Schema.Types.ObjectId, ref: 'User' },
    doneAt: Date,
    comment: { type: String, default: '' }, // what the team changed
    proof: [{ type: Schema.Types.ObjectId, ref: 'Image' }],
    review: new Schema({ state: { type: String, enum: ['confirmed', 'returned'] }, by: String, note: { type: String, default: '' }, at: Date }, { _id: false }),
  },
  { timestamps: true },
);
export const Recommendation = model('Recommendation', recommendationSchema);

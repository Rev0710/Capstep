import mongoose from 'mongoose';

export class HttpError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

// Checks the request body against a zod schema and returns only the known fields.
export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;
  const fields = {};
  for (const issue of result.error.issues) fields[issue.path.join('.') || 'form'] ??= issue.message;
  throw new HttpError(400, Object.values(fields)[0], fields);
}

export function checkId(id) {
  if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) throw new HttpError(404, 'We could not find that.');
  return id;
}

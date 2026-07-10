export type AppErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "ALREADY_ANSWERED"
  | "VERSION_MISMATCH"
  | "SESSION_COMPLETED"
  | "VALIDATION_FAILED"
  | "PUBLISH_BLOCKED"
  | "UNPROCESSABLE";

const HTTP_STATUS: Record<AppErrorCode, number> = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  ALREADY_ANSWERED: 409,
  VERSION_MISMATCH: 409,
  SESSION_COMPLETED: 409,
  VALIDATION_FAILED: 400,
  PUBLISH_BLOCKED: 422,
  UNPROCESSABLE: 422,
};

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly httpStatus: number;
  readonly details: unknown;

  constructor(code: AppErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.httpStatus = HTTP_STATUS[code];
    this.details = details;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export const notFound = (message: string): AppError =>
  new AppError("NOT_FOUND", message);
export const forbidden = (message: string): AppError =>
  new AppError("FORBIDDEN", message);
export const unauthorized = (message = "Sign in required"): AppError =>
  new AppError("UNAUTHORIZED", message);
export const conflict = (code: AppErrorCode, message: string): AppError =>
  new AppError(code, message);
export const unprocessable = (message: string, details?: unknown): AppError =>
  new AppError("UNPROCESSABLE", message, details);

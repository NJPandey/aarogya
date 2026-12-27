export class AppError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface FieldIssue {
  field: string;
  message: string;
}

export function validationError(issues: FieldIssue[], message?: string): AppError {
  return new AppError(
    400,
    'VALIDATION_ERROR',
    message ?? 'Please check the highlighted fields and try again.',
    issues,
  );
}

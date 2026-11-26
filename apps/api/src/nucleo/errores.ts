export class DomainError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(code: string, message: string, statusCode = 409, details?: unknown) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }

  static badRequest(code: string, message: string, details?: unknown): DomainError {
    return new DomainError(code, message, 400, details);
  }

  static forbidden(code: string, message: string): DomainError {
    return new DomainError(code, message, 403);
  }

  static notFound(code: string, message: string): DomainError {
    return new DomainError(code, message, 404);
  }

  static conflict(code: string, message: string): DomainError {
    return new DomainError(code, message, 409);
  }

  static badGateway(code: string, message: string): DomainError {
    return new DomainError(code, message, 502);
  }
}

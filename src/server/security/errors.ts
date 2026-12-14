export class AccessError extends Error {
  constructor(public readonly status: 401 | 403 | 404) {
    super("Access unavailable");
  }
}
export class InputError extends Error {
  constructor() {
    super("Invalid request");
  }
}
// Only fixed, operator-facing domain messages may be passed to this class.
export class OperationError extends Error {}
export class RateLimitError extends Error {
  constructor() {
    super("Please try again later");
  }
}

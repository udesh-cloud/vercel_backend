import 'express-serve-static-core';

declare module 'express-serve-static-core' {
  interface Request {
    body?: any;
    params?: any;
    query?: any;
    headers?: any;
    cookies?: any;
    user?: {
      id: string;
      email: string;
      role?: any;
    } | undefined;
  }
}

import 'express-serve-static-core';

declare module 'express-serve-static-core' {
  interface Request {
    body?: any;
    params?: any;
    query?: any;
    headers?: any;
    cookies?: any;
    protocol?: string;
    ip?: string;
    user?: {
      id: string;
      email: string;
      role?: any;
    } | undefined;
    get(name: string): string | undefined;
    header(name: string): string | undefined;
  }
}

// Global Express namespace augmentation for compatibility
declare global {
  namespace Express {
    interface Request {
      body?: any;
      params?: any;
      query?: any;
      headers?: any;
      cookies?: any;
      protocol?: string;
      ip?: string;
      user?: any;
      get(name: string): string | undefined;
      header(name: string): string | undefined;
    }
  }
}


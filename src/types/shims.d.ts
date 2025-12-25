// Shim module declarations to avoid TS7016 when @types are not installed
declare module 'express';
declare module 'cors';
declare module 'morgan';
declare module 'cookie-parser';
declare module 'jsonwebtoken';
declare module 'multer';
declare module 'nodemailer';
declare module 'uuid';

// fallback for packages that export namespaces/types referenced in code
declare namespace Express {
  interface Request {
    body?: any;
    params?: any;
    query?: any;
    headers?: any;
    cookies?: any;
    user?: any;
  }
}

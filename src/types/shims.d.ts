// Comprehensive shim declarations for Express and related modules
declare module 'express' {
  export interface Request {
    body?: any;
    params?: any;
    query?: any;
    headers?: any;
    cookies?: any;
    user?: any;
    protocol?: string;
    ip?: string;
    get(name: string): string | undefined;
    header(name: string): string | undefined;
  }

  export interface Response {
    status(code: number): Response;
    json(body?: any): Response;
    send(body?: any): Response;
    sendStatus(code: number): Response;
    setHeader(name: string, value: string | string[]): Response;
  }

  export interface NextFunction {
    (err?: any): void;
  }

  export interface Application {
    listen(port: number, callback?: () => void): any;
    use(...handlers: any[]): Application;
    get(path: string, ...handlers: any[]): Application;
    post(path: string, ...handlers: any[]): Application;
    put(path: string, ...handlers: any[]): Application;
    patch(path: string, ...handlers: any[]): Application;
    delete(path: string, ...handlers: any[]): Application;
  }

  export interface Router {
    use(...handlers: any[]): Router;
    get(path: string, ...handlers: any[]): Router;
    post(path: string, ...handlers: any[]): Router;
    put(path: string, ...handlers: any[]): Router;
    patch(path: string, ...handlers: any[]): Router;
    delete(path: string, ...handlers: any[]): Router;
  }

  function Router(): Router;
  export default function express(): Application;
}

declare module 'cors' {
  import { Request, Response, NextFunction } from 'express';
  function cors(options?: any): (req: Request, res: Response, next: NextFunction) => void;
  export = cors;
}

declare module 'morgan' {
  import { Request, Response } from 'express';
  function morgan(format: string, options?: any): (req: Request, res: Response, next: any) => void;
  export = morgan;
}

declare module 'cookie-parser' {
  import { Request, Response, NextFunction } from 'express';
  function cookieParser(secret?: string, options?: any): (req: Request, res: Response, next: NextFunction) => void;
  export = cookieParser;
}

declare module 'jsonwebtoken' {
  export function sign(payload: any, secret: string, options?: any): string;
  export function verify(token: string, secret: string, options?: any): any;
  export function decode(token: string, options?: any): any;
}

declare module 'multer' {
  import { Request } from 'express';
  
  namespace Express {
    interface Request {
      file?: any;
      files?: any;
    }
  }

  interface Options {
    storage?: any;
    fileFilter?: any;
    limits?: any;
  }

  interface Multer {
    single(fieldName: string): any;
    array(fieldName: string, maxCount?: number): any;
    fields(fields: any[]): any;
    any(): any;
  }

  function multer(options?: Options): Multer;
  
  namespace multer {
    function diskStorage(options: any): any;
    function memoryStorage(): any;
  }

  export = multer;
}

declare module 'nodemailer' {
  export function createTransport(options: any): any;
}

declare module 'uuid' {
  export function v4(): string;
  export function v1(): string;
}

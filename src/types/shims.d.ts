// Comprehensive shim declarations for Express and related modules
declare module 'express' {
  function express(): express.Application;

  namespace express {
    interface CookieOptions {
      maxAge?: number;
      signed?: boolean;
      httpOnly?: boolean;
      secure?: boolean;
      path?: string;
      domain?: string;
      sameSite?: boolean | 'lax' | 'strict' | 'none';
    }

    interface Request {
      body?: any;
      params?: any;
      query?: any;
      url: string;
      headers?: any;
      cookies?: any;
      user?: any;
      protocol?: string;
      ip?: string;
      get(name: string): string | undefined;
      header(name: string): string | undefined;
    }

    interface Response {
      status(code: number): Response;
      json(body?: any): Response;
      send(body?: any): Response;
      sendStatus(code: number): Response;
      setHeader(name: string, value: string | string[]): Response;
      getHeader(name: string): string | number | string[] | undefined;
      cookie(name: string, value: any, options?: CookieOptions): Response;
      clearCookie(name: string, options?: CookieOptions): Response;
      set(field: string | Record<string, string>, val?: string): Response;
    }

    interface NextFunction {
      (err?: any): void;
    }

    // Use a permissive handler signature so user-defined route handlers
    // (including `AuthenticatedRequest` variants) are accepted during compile.
    type RequestHandler = (...args: any[]) => any;

    interface Application {
      listen(port?: number | string, callback?: () => void): any;
      use(path: string, ...handlers: Array<RequestHandler | Application | Router>): Application;
      use(...handlers: Array<RequestHandler | Application | Router>): Application;
      get(path: string, ...handlers: Array<RequestHandler | Router>): Application;
      post(path: string, ...handlers: Array<RequestHandler | Router>): Application;
      put(path: string, ...handlers: Array<RequestHandler | Router>): Application;
      patch(path: string, ...handlers: Array<RequestHandler | Router>): Application;
      delete(path: string, ...handlers: Array<RequestHandler | Router>): Application;
      static(root: string, options?: { setHeaders?: (res: any, filePath?: string) => void } & any): RequestHandler;
      json(): RequestHandler;
      Router(): Router;
    }

    interface Router {
      use(...handlers: Array<RequestHandler | Router>): Router;
      get(path: string, ...handlers: Array<RequestHandler | Router>): Router;
      post(path: string, ...handlers: Array<RequestHandler | Router>): Router;
      put(path: string, ...handlers: Array<RequestHandler | Router>): Router;
      patch(path: string, ...handlers: Array<RequestHandler | Router>): Router;
      delete(path: string, ...handlers: Array<RequestHandler | Router>): Router;
    }

    interface Multer {
      single(fieldName: string): any;
      array(fieldName: string, maxCount?: number): any;
      fields(fields: any[]): any;
      any(): any;
    }

    function Router(): Router;
    // express-level helpers like express.json() and express.static()
    function json(): RequestHandler;
    function static(root: string, options?: { setHeaders?: (res: any, filePath?: string) => void } & any): RequestHandler;
  }

  export type Request = express.Request;
  export type Response = express.Response;
  export type NextFunction = express.NextFunction;
  export type Router = express.Router;
  export type Application = express.Application;
  export = express;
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
    function diskStorage(options: {
      destination?: (req: any, file: any, cb: (err: any, dest?: string) => void) => void;
      filename?: (req: any, file: any, cb: (err: any, name?: string) => void) => void;
      [k: string]: any;
    }): any;
    function memoryStorage(): any;
  }

  export = multer;
}

// Ensure global Express namespace has Multer type for code referencing global.Express.Multer
declare namespace Express {
  interface Multer {
    single(fieldName: string): any;
    array(fieldName: string, maxCount?: number): any;
    fields(fields: any[]): any;
    any(): any;
  }
  
  namespace Multer {
    interface File {
      fieldname: string;
      originalname: string;
      encoding: string;
      mimetype: string;
      size?: number;
      destination?: string;
      filename?: string;
      path?: string;
      buffer: Buffer;
    }
  }
}

// (named types are exported above within the same "express" declaration)

declare module 'nodemailer' {
  export function createTransport(options: any): any;
}

declare module 'uuid' {
  export function v4(): string;
  export function v1(): string;
}

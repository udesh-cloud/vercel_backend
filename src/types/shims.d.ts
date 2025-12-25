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

    type RequestHandler = (req: Request, res: Response, next?: NextFunction) => any;

    interface Application {
      listen(port?: number | string, callback?: () => void): any;
      use(...handlers: Array<RequestHandler | Application | Router | any>): Application;
      get(path: string, ...handlers: Array<RequestHandler | any>): Application;
      post(path: string, ...handlers: Array<RequestHandler | any>): Application;
      put(path: string, ...handlers: Array<RequestHandler | any>): Application;
      patch(path: string, ...handlers: Array<RequestHandler | any>): Application;
      delete(path: string, ...handlers: Array<RequestHandler | any>): Application;
      static(root: string, options?: any): any;
      json(): any;
      Router(): Router;
    }

    interface Router {
      use(...handlers: Array<RequestHandler | any>): Router;
      get(path: string, ...handlers: Array<RequestHandler | any>): Router;
      post(path: string, ...handlers: Array<RequestHandler | any>): Router;
      put(path: string, ...handlers: Array<RequestHandler | any>): Router;
      patch(path: string, ...handlers: Array<RequestHandler | any>): Router;
      delete(path: string, ...handlers: Array<RequestHandler | any>): Router;
    }

    interface Multer {
      single(fieldName: string): any;
      array(fieldName: string, maxCount?: number): any;
      fields(fields: any[]): any;
      any(): any;
    }

    function Router(): Router;
    // express-level helpers like express.json() and express.static()
    function json(): any;
    function static(root: string, options?: any): any;
  }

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
    function diskStorage(options: any): any;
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

// Provide named exports for `Request`/`Response` so files using
// `import { Request, Response } from 'express'` compile.
declare module 'express' {
  import * as core from 'express-serve-static-core';
  export type Request = core.Request;
  export type Response = core.Response;
  export type NextFunction = core.NextFunction;
  export type Router = core.Router;
  export type Application = core.Application;
  const express: any;
  export default express;
}

declare module 'nodemailer' {
  export function createTransport(options: any): any;
}

declare module 'uuid' {
  export function v4(): string;
  export function v1(): string;
}

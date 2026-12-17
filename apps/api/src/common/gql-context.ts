import type { Request, Response } from 'express';
import type { Loaders } from './loaders/loader.factory.js';

export interface GqlContext {
  req: Request;
  res: Response;
  loaders: Loaders;
}

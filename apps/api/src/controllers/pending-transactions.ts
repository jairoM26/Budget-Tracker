import { Request, Response, NextFunction } from "express";
import * as pendingTxService from "../services/pending-transactions";
import { suggestCategory } from "../services/category-suggestion";

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await pendingTxService.list(req.user.id, req.query as never);
    res.json({ success: true, data: result.data, meta: result.meta });
  } catch (error) {
    next(error);
  }
}

export async function getById(req: Request, res: Response, next: NextFunction) {
  try {
    const pt = await pendingTxService.getById(req.user.id, req.params.id);
    res.json({ success: true, data: pt });
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    const pt = await pendingTxService.update(req.user.id, req.params.id, req.body);
    res.json({ success: true, data: pt });
  } catch (error) {
    next(error);
  }
}

export async function approve(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await pendingTxService.approve(req.user.id, req.params.id);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function reject(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await pendingTxService.reject(req.user.id, req.params.id);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function batchApprove(req: Request, res: Response, next: NextFunction) {
  try {
    const results = await pendingTxService.batchApprove(req.user.id, req.body.ids);
    res.json({ success: true, data: results });
  } catch (error) {
    next(error);
  }
}

export async function batchReject(req: Request, res: Response, next: NextFunction) {
  try {
    const results = await pendingTxService.batchReject(req.user.id, req.body.ids);
    res.json({ success: true, data: results });
  } catch (error) {
    next(error);
  }
}

export async function suggest(req: Request, res: Response, next: NextFunction) {
  try {
    const { merchant, description } = req.body;
    const suggestion = await suggestCategory(req.user.id, merchant, description);
    res.json({ success: true, data: suggestion });
  } catch (error) {
    next(error);
  }
}

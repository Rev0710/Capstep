import { Router } from 'express';
import { Template } from '../models/index.js';
import { methods } from '../data/templates.js';
import { aiReady } from '../lib/ai.js';

const router = Router();
router.get('/', async (req, res) => {
  const types = await Template.find().sort('order').lean();
  res.json({
    types: types.map((t) => ({ type: t.type, title: t.title, about: t.about, example: t.example, installQuestion: t.installQuestion, tools: t.tools.map((x) => x.name) })),
    methods,
    ai: aiReady(),
  });
});
export default router;

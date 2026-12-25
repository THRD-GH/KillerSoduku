import { generatePuzzle } from '../core/generator.ts';
import type { PuzzleId } from '../core/types.ts';
import { answerWith } from '../kit/making.ts';

answerWith((id: PuzzleId) => generatePuzzle(id.level, id.number));

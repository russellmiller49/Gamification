import { init } from "@paralleldrive/cuid2";

/**
 * Application-generated ids (e.g. answer-option ids embedded in question
 * content JSON). Database rows use Prisma's @default(cuid()).
 */
export const createId = init({ length: 12 });

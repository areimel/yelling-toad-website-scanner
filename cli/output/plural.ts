// "1 URL", "2 URLs", "1,200 issues": a count and its noun.
import { formatCount } from "../../shared/format";

export const plural = (n: number, one: string, many = `${one}s`): string => `${formatCount(n)} ${n === 1 ? one : many}`;

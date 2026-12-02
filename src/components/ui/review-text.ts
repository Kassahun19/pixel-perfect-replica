import { isValidElement, type ReactNode } from "react";

export function reviewRowText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(reviewRowText).join(" ");
  if (!isValidElement<{ children?: ReactNode; title?: string }>(node)) return "";
  if (node.type === "button") return "";
  return [node.props.title ?? "", reviewRowText(node.props.children)].join(" ");
}
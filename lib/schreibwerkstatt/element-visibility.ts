/** Keep hidden quizzes inactive in browsers without Element.checkVisibility. */
export function isElementVisible(element: HTMLElement | null): boolean {
  if (!element) return false;
  if (typeof element.checkVisibility === "function") return element.checkVisibility();
  return element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
}

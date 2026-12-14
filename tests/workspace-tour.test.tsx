import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceTour } from "@/components/WorkspaceTour";

class MinimalNode {
  nodeType: number;
  parentNode: MinimalNode | null = null;
  childNodes: MinimalNode[] = [];
  ownerDocument: MinimalDocument | null = null;

  constructor(nodeType: number, ownerDocument: MinimalDocument | null) {
    this.nodeType = nodeType;
    this.ownerDocument = ownerDocument;
  }

  get firstChild(): MinimalNode | null {
    return this.childNodes[0] ?? null;
  }

  appendChild<T extends MinimalNode>(child: T): T {
    if (child.parentNode) {
      child.parentNode.removeChild(child);
    }
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore<T extends MinimalNode>(
    newChild: T,
    refChild: MinimalNode | null
  ): T {
    if (!refChild) return this.appendChild(newChild);
    if (newChild.parentNode) {
      newChild.parentNode.removeChild(newChild);
    }
    const idx = this.childNodes.indexOf(refChild);
    if (idx === -1) return this.appendChild(newChild);
    newChild.parentNode = this;
    this.childNodes.splice(idx, 0, newChild);
    return newChild;
  }

  removeChild<T extends MinimalNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx !== -1) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  get textContent(): string {
    return this.childNodes.map((child) => child.textContent).join("");
  }

  set textContent(value: string) {
    this.childNodes = [];
    if (value && this.ownerDocument) {
      this.appendChild(this.ownerDocument.createTextNode(value));
    }
  }

  addEventListener(): void {}
  removeEventListener(): void {}
  dispatchEvent(): boolean {
    return true;
  }
}

class MinimalText extends MinimalNode {
  nodeValue: string;

  constructor(text: string, ownerDocument: MinimalDocument) {
    super(3, ownerDocument);
    this.nodeValue = text;
  }

  override get textContent(): string {
    return this.nodeValue;
  }

  override set textContent(value: string) {
    this.nodeValue = value;
  }
}

class MinimalElement extends MinimalNode {
  tagName: string;
  namespaceURI = "http://www.w3.org/1999/xhtml";
  attributes = new Map<string, string>();
  style: Record<string, string> = {};
  className = "";
  type = "";

  constructor(tagName: string, ownerDocument: MinimalDocument) {
    super(1, ownerDocument);
    this.tagName = tagName.toUpperCase();
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  focus(): void {}
  scrollIntoView(): void {}
  getBoundingClientRect() {
    return {
      top: 100,
      left: 40,
      bottom: 160,
      right: 340,
      width: 300,
      height: 60,
      x: 40,
      y: 100,
      toJSON: () => ({}),
    };
  }
}

class MinimalDocument extends MinimalNode {
  documentElement: MinimalElement;
  body: MinimalElement;
  defaultView: unknown = null;
  activeElement: MinimalElement | null = null;

  constructor() {
    super(9, null);
    this.ownerDocument = this;
    this.documentElement = new MinimalElement("html", this);
    this.body = new MinimalElement("body", this);
    this.documentElement.appendChild(this.body);
    this.appendChild(this.documentElement);
  }

  createElement(tagName: string): MinimalElement {
    return new MinimalElement(tagName, this);
  }

  createElementNS(_ns: string, tagName: string): MinimalElement {
    return new MinimalElement(tagName, this);
  }

  createTextNode(text: string): MinimalText {
    return new MinimalText(text, this);
  }

  createComment(): MinimalNode {
    return new MinimalNode(8, this);
  }

  querySelector(): MinimalElement | null {
    return null;
  }
}

function collectElements(
  node: MinimalNode,
  predicate: (el: MinimalElement) => boolean,
  out: MinimalElement[] = []
): MinimalElement[] {
  if (node instanceof MinimalElement && predicate(node)) {
    out.push(node);
  }
  for (const child of node.childNodes) {
    collectElements(child, predicate, out);
  }
  return out;
}

describe("WorkspaceTour", () => {
  let doc: MinimalDocument;
  let root: Root | null = null;
  let listeners: Record<string, Array<(e: unknown) => void>>;

  beforeEach(() => {
    doc = new MinimalDocument();
    listeners = {};
    const fakeWindow = {
      document: doc,
      HTMLIFrameElement: class HTMLIFrameElement {},
      innerWidth: 1280,
      innerHeight: 800,
      addEventListener: (event: string, cb: (e: unknown) => void) => {
        listeners[event] = listeners[event] ?? [];
        listeners[event].push(cb);
      },
      removeEventListener: (event: string, cb: (e: unknown) => void) => {
        listeners[event] = (listeners[event] ?? []).filter((fn) => fn !== cb);
      },
      requestAnimationFrame: (cb: () => void) => {
        cb();
        return 1;
      },
      cancelAnimationFrame: () => {},
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    };
    doc.defaultView = fakeWindow;

    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", fakeWindow);
    vi.stubGlobal("Node", MinimalNode);
    vi.stubGlobal("Element", MinimalElement);
    vi.stubGlobal("HTMLElement", MinimalElement);
    vi.stubGlobal("HTMLIFrameElement", fakeWindow.HTMLIFrameElement);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    vi.unstubAllGlobals();
  });

  it("renders 5 steps, advances Next/Back, and dismisses on Escape", () => {
    const onDismiss = vi.fn();
    const onStepChange = vi.fn();
    const container = doc.createElement("div");
    root = createRoot(container as unknown as Element);

    function Harness() {
      const [step, setStep] = React.useState(0);
      return (
        <WorkspaceTour
          isOpen={true}
          currentStep={step}
          onStepChange={(next) => {
            setStep(next);
            onStepChange(next);
          }}
          onDismiss={onDismiss}
        />
      );
    }

    act(() => {
      root?.render(<Harness />);
    });

    const dialogs = collectElements(
      container,
      (el) => el.getAttribute("role") === "dialog"
    );
    expect(dialogs.length).toBe(1);
    expect(dialogs[0].getAttribute("aria-modal")).toBe("false");
    expect(container.textContent).toContain("1 of 5");
    expect(container.textContent).toContain("Verbatim Trace");

    const findButton = (label: string) =>
      collectElements(
        container,
        (el) => el.tagName === "BUTTON" && el.textContent.includes(label)
      )[0];

    act(() => {
      findButton("Next").attributes.set("data-clicked", "1");
      // Trigger React click via fiber props
      const btn = findButton("Next") as unknown as Record<string, unknown>;
      const propsKey = Object.keys(btn).find((k) =>
        k.startsWith("__reactProps$")
      );
      if (propsKey) {
        (btn[propsKey] as { onClick?: () => void }).onClick?.();
      }
    });
    expect(container.textContent).toContain("2 of 5");
    expect(container.textContent).toContain("Added by you");
    expect(onStepChange).toHaveBeenCalledWith(1);

    // Advance to step 5
    for (let i = 0; i < 3; i++) {
      act(() => {
        const btn = findButton("Next") as unknown as Record<string, unknown>;
        const propsKey = Object.keys(btn).find((k) =>
          k.startsWith("__reactProps$")
        );
        if (propsKey) {
          (btn[propsKey] as { onClick?: () => void }).onClick?.();
        }
      });
    }
    expect(container.textContent).toContain("5 of 5");
    expect(container.textContent).toContain("Outage fallback");

    // Step back to 4 of 5
    act(() => {
      const btn = findButton("Back") as unknown as Record<string, unknown>;
      const propsKey = Object.keys(btn).find((k) =>
        k.startsWith("__reactProps$")
      );
      if (propsKey) {
        (btn[propsKey] as { onClick?: () => void }).onClick?.();
      }
    });
    expect(container.textContent).toContain("4 of 5");
    expect(container.textContent).toContain("Quote Draft audit");

    // Dismiss on Escape
    act(() => {
      for (const handler of listeners.keydown ?? []) {
        handler({ key: "Escape", preventDefault: () => {} });
      }
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

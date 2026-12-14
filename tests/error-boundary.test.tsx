import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "@/components/ErrorBoundary";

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
}

class MinimalDocument extends MinimalNode {
  documentElement: MinimalElement;
  body: MinimalElement;
  defaultView: unknown = null;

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
}

function ThrowingChild(): React.ReactNode {
  throw new Error("Simulated render crash");
}

describe("ErrorBoundary", () => {
  let doc: MinimalDocument;
  let root: Root | null = null;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    doc = new MinimalDocument();
    const fakeWindow = {
      document: doc,
      HTMLIFrameElement: class HTMLIFrameElement {},
      addEventListener: () => {},
      removeEventListener: () => {},
      location: { reload: vi.fn() },
      localStorage: { removeItem: vi.fn() },
    };
    doc.defaultView = fakeWindow;

    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", fakeWindow);
    vi.stubGlobal("Node", MinimalNode);
    vi.stubGlobal("Element", MinimalElement);
    vi.stubGlobal("HTMLElement", MinimalElement);

    // Suppress expected React error-boundary logging while rendering ThrowingChild.
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    errorSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it("renders the 'Clear Saved Data & Reload' fallback when a child throws", () => {
    const container = doc.createElement("div");
    root = createRoot(container as unknown as Element);

    act(() => {
      root?.render(
        <ErrorBoundary>
          <ThrowingChild />
        </ErrorBoundary>
      );
    });

    expect(container.textContent).toContain("Workspace encountered an error");
    expect(container.textContent).toContain("Simulated render crash");
    expect(container.textContent).toContain("Try Again");
    expect(container.textContent).toContain("Clear Saved Data & Reload");

    const buttons: MinimalElement[] = [];
    const collectButtons = (node: MinimalNode): void => {
      if (node instanceof MinimalElement && node.tagName === "BUTTON") {
        buttons.push(node);
      }
      for (const child of node.childNodes) {
        collectButtons(child);
      }
    };
    collectButtons(container);
    expect(
      buttons.some((btn) => btn.textContent === "Clear Saved Data & Reload")
    ).toBe(true);
  });
});

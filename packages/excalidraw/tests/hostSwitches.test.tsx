import React from "react";

import { Excalidraw } from "../index";
import { isSnappingEnabled } from "../snapping";

import { API } from "./helpers/api";
import {
  GlobalTestState,
  act,
  fireEvent,
  mockBoundingClientRect,
  render,
  restoreOriginalGetBoundingClientRect,
  unmountComponent,
  waitFor,
} from "./test-utils";

import type { ExcalidrawProps } from "../types";

const { h } = window;

const find = async (selector: string) =>
  waitFor(() => {
    const element = document.querySelector<HTMLElement>(selector);
    expect(element).not.toBeNull();
    return element!;
  });

const has = (parent: ParentNode, testId: string) =>
  !!parent.querySelector(`[data-testid="${testId}"]`);

/** a rectangle, selected, with its context menu open */
const openContextMenu = async () => {
  const rect = API.createElement({ type: "rectangle", x: 0, y: 0 });
  API.setElements([rect]);
  API.setSelectedElements([rect]);
  fireEvent.contextMenu(GlobalTestState.interactiveCanvas, {
    button: 2,
    clientX: rect.x,
    clientY: rect.y,
  });
  return find(".context-menu");
};

beforeEach(() => {
  unmountComponent();
  localStorage.clear();
  // radix-ui measures its popovers
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a hidden library", () => {
  it("is not offered in the context menu", async () => {
    await render(<Excalidraw />);
    expect(has(await openContextMenu(), "addToLibrary")).toBe(true);
    unmountComponent();

    await render(<Excalidraw hideLibrary={true} />);
    const menu = await openContextMenu();
    expect(has(menu, "addToLibrary")).toBe(false);
    expect(has(menu, "copy")).toBe(true);
  });

  it("has no browse button when it is empty either", async () => {
    const browseButton = async (props: ExcalidrawProps) => {
      await render(<Excalidraw {...props} />);
      act(() => {
        h.setState({ openSidebar: { name: "default", tab: "library" } });
      });
      const library = await find(
        ".layer-ui__library .library-menu-items-container",
      );
      return library.querySelector(".library-menu-browse-button");
    };

    expect(await browseButton({})).not.toBeNull();
    unmountComponent();

    expect(await browseButton({ hideLibraryBrowseButton: true })).toBeNull();
  });
});

describe("the popup of a link", () => {
  afterEach(() => {
    restoreOriginalGetBoundingClientRect();
  });

  it.each([
    [320, 0],
    [320, 300],
    [1024, 0],
    [1024, 500],
    [1024, 1000],
  ])(
    "stays inside an editor %i wide, for an element at %i",
    async (width, x) => {
      mockBoundingClientRect({ width, height: 600 });
      await render(<Excalidraw />);
      const element = API.createElement({
        type: "rectangle",
        x,
        y: 0,
        width: 40,
        height: 40,
      });
      API.setElements([{ ...element, link: "https://example.com/" }]);
      API.setSelectedElements([element]);
      act(() => {
        h.setState({ width, height: 600, showHyperlinkPopup: "editor" });
      });

      const { style } = await find(".excalidraw-hyperlinkContainer");
      const [left, top, popupWidth] = [style.left, style.top, style.width].map(
        parseFloat,
      );
      expect(popupWidth).toBe(Math.min(380, width - 16));
      expect(left).toBeGreaterThanOrEqual(8);
      expect(left + popupWidth).toBeLessThanOrEqual(width - 8);
      expect(top).toBeGreaterThanOrEqual(8);
    },
  );
});

describe("objectsSnapModeEnabled", () => {
  const snaps = () =>
    isSnappingEnabled({
      app: h.app,
      event: { shiftKey: false, altKey: false, ctrlKey: false, metaKey: false },
      selectedElements: [],
    });

  it("is the user's by default", async () => {
    await render(<Excalidraw />);
    expect(snaps()).toBe(false);
    act(() => {
      h.setState({ objectsSnapModeEnabled: true });
    });
    expect(snaps()).toBe(true);
  });

  it("is the host's when given", async () => {
    await render(<Excalidraw objectsSnapModeEnabled={true} />);
    expect(snaps()).toBe(true);
    unmountComponent();

    await render(
      <Excalidraw
        objectsSnapModeEnabled={false}
        initialData={{ appState: { objectsSnapModeEnabled: true } }}
      />,
    );
    expect(snaps()).toBe(false);
  });
});

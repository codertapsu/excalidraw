import React from "react";

import { FONT_FAMILY } from "@excalidraw/common";

import type { FontFamilyValues } from "@excalidraw/element/types";

import { createPasteEvent } from "../clipboard";
import { CommandPalette, Excalidraw } from "../index";
import english from "../locales/en.json";
import vietnamese from "../locales/vi-VN.json";
import { isSnappingEnabled } from "../snapping";

import { API } from "./helpers/api";
import { Keyboard } from "./helpers/ui";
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

import type { ExcalidrawProps, UIOptions } from "../types";

const { h } = window;

/** one that may be embedded */
const LINK = "https://www.youtube.com/watch?v=gkGMXY0wekg";

/** what a host hands over that wants none of the tools it may take out */
const NO_EXTRA_TOOLS: UIOptions["tools"] = {
  image: false,
  frame: false,
  embeddable: false,
  laser: false,
  mermaid: false,
};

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
  restoreOriginalGetBoundingClientRect();
});

describe("UIOptions.tools", () => {
  const openExtraTools = async (
    formFactor: "phone" | "desktop",
    props: ExcalidrawProps = {},
  ) => {
    await render(
      <Excalidraw
        {...props}
        UIOptions={{ ...props.UIOptions, getFormFactor: () => formFactor }}
      />,
    );
    fireEvent.resize(window);
    await waitFor(() =>
      expect(h.app.editorInterface.formFactor).toBe(formFactor),
    );
    fireEvent.click(await find(".App-toolbar__extra-tools-trigger"));
    return find(".App-toolbar__extra-tools-dropdown");
  };

  it.each(["phone", "desktop"] as const)(
    "leaves every tool in by default (%s)",
    async (formFactor) => {
      const menu = await openExtraTools(formFactor);

      for (const tool of ["frame", "embeddable", "laser", "mermaid"]) {
        expect([tool, has(menu, `toolbar-${tool}`)]).toEqual([tool, true]);
      }
      expect(menu.textContent).toContain("Generate");
    },
  );

  it.each(["phone", "desktop"] as const)(
    "takes them out of the menu, and the heading with them (%s)",
    async (formFactor) => {
      const menu = await openExtraTools(formFactor, {
        aiEnabled: false,
        UIOptions: { tools: NO_EXTRA_TOOLS },
      });

      for (const tool of Object.keys(NO_EXTRA_TOOLS)) {
        expect([tool, has(document, `toolbar-${tool}`)]).toEqual([tool, false]);
      }
      expect(has(menu, "toolbar-autoshape")).toBe(true);
      expect(menu.textContent).not.toContain("Generate");
    },
  );

  it.each(["frame", "embeddable", "laser", "mermaid"] as const)(
    "takes out %s alone",
    async (tool) => {
      const menu = await openExtraTools("phone", {
        UIOptions: { tools: { [tool]: false } },
      });

      for (const other of ["frame", "embeddable", "laser", "mermaid"]) {
        expect([other, has(menu, `toolbar-${other}`)]).toEqual([
          other,
          other !== tool,
        ]);
      }
    },
  );

  it("takes out what a wide phone shows beside the menu", async () => {
    const beside = async (tools: UIOptions["tools"]) => {
      mockBoundingClientRect({ width: 600, height: 800 });
      const menu = await openExtraTools("phone", { UIOptions: { tools } });
      return ["text", "image", "frame"].filter(
        (tool) =>
          has(document, `toolbar-${tool}`) && !has(menu, `toolbar-${tool}`),
      );
    };

    expect(await beside({})).toEqual(["text", "image", "frame"]);
    unmountComponent();

    expect(await beside(NO_EXTRA_TOOLS)).toEqual(["text"]);
  });

  it("takes out the laser of a live room", async () => {
    const isThere = () => !!document.querySelector(".ToolIcon__LaserPointer");

    await render(<Excalidraw isCollaborating={true} />);
    expect(isThere()).toBe(true);
    unmountComponent();

    await render(
      <Excalidraw
        isCollaborating={true}
        UIOptions={{ tools: { laser: false } }}
      />,
    );
    expect(isThere()).toBe(false);
  });

  it("takes out their shortcuts", async () => {
    const pressBoth = () =>
      ["f", "k"].map((key) => {
        act(() => h.app.setActiveTool({ type: "selection" }));
        Keyboard.keyPress(key);
        return h.state.activeTool.type;
      });

    await render(<Excalidraw handleKeyboardGlobally={true} />);
    expect(pressBoth()).toEqual(["frame", "laser"]);
    unmountComponent();

    await render(
      <Excalidraw
        handleKeyboardGlobally={true}
        UIOptions={{ tools: NO_EXTRA_TOOLS }}
      />,
    );
    expect(pressBoth()).toEqual(["selection", "selection"]);
  });

  it("takes out their commands", async () => {
    const commands = async (props: ExcalidrawProps) => {
      await render(
        <Excalidraw {...props}>
          <CommandPalette />
        </Excalidraw>,
      );
      act(() => {
        h.setState({ openDialog: { name: "commandPalette" } });
      });
      const palette = await find(".command-palette-dialog");
      await waitFor(() =>
        expect(palette.textContent).toContain(english.toolBar.rectangle),
      );
      return palette.textContent!;
    };
    const names = [
      english.toolBar.frame,
      english.toolBar.embeddable,
      english.toolBar.laser,
      english.toolBar.mermaidToExcalidraw,
      english.toolBar.library,
    ];

    const all = await commands({});
    expect(names.filter((name) => all.includes(name))).toEqual(names);
    unmountComponent();

    const fewer = await commands({
      hideLibrary: true,
      UIOptions: { tools: NO_EXTRA_TOOLS },
    });
    expect(names.filter((name) => fewer.includes(name))).toEqual([]);
  });

  it("offers no frame around a selection without the frame tool", async () => {
    await render(<Excalidraw />);
    expect(has(await openContextMenu(), "wrapSelectionInFrame")).toBe(true);
    unmountComponent();

    await render(<Excalidraw UIOptions={{ tools: { frame: false } }} />);
    expect(has(await openContextMenu(), "wrapSelectionInFrame")).toBe(false);
  });

  it("pastes a link as text without the embeddable tool", async () => {
    Object.assign(document, {
      elementFromPoint: () => GlobalTestState.canvas,
    });
    const paste = async (tools: UIOptions["tools"]) => {
      await render(<Excalidraw autoFocus={true} UIOptions={{ tools }} />);
      document.dispatchEvent(
        createPasteEvent({
          types: { "text/plain": LINK },
        }),
      );
      await waitFor(() => expect(h.elements.length).toBe(1));
      return h.elements[0].type;
    };

    expect(await paste({})).toBe("embeddable");
    unmountComponent();

    expect(await paste({ embeddable: false })).toBe("text");
  });

  it("leaves a dropped link alone without the embeddable tool", async () => {
    const drop = async (tools: UIOptions["tools"]) => {
      await render(<Excalidraw UIOptions={{ tools }} />);
      await API.drop([{ kind: "string", type: "text/plain", value: LINK }]);
      // long enough for the editor to read what was dropped
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      return h.elements.map(({ type }) => type);
    };

    expect(await drop({})).toEqual(["embeddable"]);
    unmountComponent();

    expect(await drop({ embeddable: false })).toEqual([]);
  });
});

describe("UIOptions.fontFamilies", () => {
  /** opens the list of fonts for a text written in the given one */
  const openFonts = async (
    fontFamily: FontFamilyValues,
    fontFamilies?: UIOptions["fontFamilies"],
  ) => {
    await render(<Excalidraw UIOptions={{ fontFamilies }} />);
    const text = API.createElement({ type: "text", text: "Aa", fontFamily });
    API.setElements([text]);
    API.setSelectedElements([text]);
    fireEvent.click(await find('[data-testid="font-family-show-fonts"]'));
    const list = await find(".dropdown-menu.fonts");
    return ["Excalifont", "Nunito", "Lilita One", "Comic Shanns"].filter(
      (name) => list.textContent!.includes(name),
    );
  };
  const quick = () =>
    ["hand-drawn", "normal", "code"].filter((name) =>
      has(document, `font-family-${name}`),
    );

  it("offers every font by default", async () => {
    expect(await openFonts(FONT_FAMILY.Excalifont)).toEqual([
      "Excalifont",
      "Nunito",
      "Lilita One",
      "Comic Shanns",
    ]);
    expect(quick()).toEqual(["hand-drawn", "normal", "code"]);
  });

  it("offers the host's fonts only", async () => {
    expect(
      await openFonts(FONT_FAMILY.Excalifont, [
        FONT_FAMILY.Excalifont,
        FONT_FAMILY.Nunito,
      ]),
    ).toEqual(["Excalifont", "Nunito"]);
    expect(quick()).toEqual(["hand-drawn", "normal"]);
  });

  it("keeps a font the scene uses already", async () => {
    expect(
      await openFonts(FONT_FAMILY["Comic Shanns"], [
        FONT_FAMILY.Excalifont,
        FONT_FAMILY.Nunito,
      ]),
    ).toEqual(["Excalifont", "Nunito", "Comic Shanns"]);
    expect(quick()).toEqual(["hand-drawn", "normal", "code"]);
  });
});

describe("UIOptions.helpButton", () => {
  it("is there by default, and goes on request", async () => {
    await render(<Excalidraw />);
    expect(document.querySelector(".help-icon")).not.toBeNull();
    unmountComponent();

    await render(<Excalidraw UIOptions={{ helpButton: false }} />);
    expect(document.querySelector(".help-icon")).toBeNull();
  });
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

describe("labels in the language of the editor", () => {
  const labelsOf = (selector: string) =>
    [...document.querySelectorAll(selector)].map((element) => [
      element.getAttribute("aria-label"),
      element.getAttribute("title"),
    ]);

  it("are not in English on the tools of a phone, nor on the fonts", async () => {
    await render(
      <Excalidraw
        langCode="vi-VN"
        UIOptions={{ getFormFactor: () => "phone" }}
      />,
    );
    fireEvent.resize(window);
    await waitFor(() => expect(h.app.editorInterface.formFactor).toBe("phone"));
    fireEvent.click(await find('[data-testid="toolbar-rectangle"]'));
    await find(".tool-popover-content");
    expect(labelsOf(".tool-popover-content button")).toEqual(
      ["rectangle", "diamond", "ellipse"].map((tool) => {
        const name =
          vietnamese.toolBar[tool as "rectangle" | "diamond" | "ellipse"];
        return [name, name];
      }),
    );
    unmountComponent();

    await render(<Excalidraw langCode="vi-VN" />);
    const text = API.createElement({ type: "text", text: "Aa" });
    API.setElements([text]);
    API.setSelectedElements([text]);
    await find('[data-testid="font-family-normal"]');
    const { handDrawn, normal, code } = vietnamese.labels;
    expect(
      [...document.querySelectorAll('[data-testid^="font-family-"][title]')]
        .map((element) => element.getAttribute("title"))
        .slice(0, 3),
    ).toEqual([handDrawn, normal, code]);
  });
});

describe("the Vietnamese translation", () => {
  const keysOf = (texts: object, prefix = ""): string[] =>
    Object.entries(texts).flatMap(([key, text]) =>
      typeof text === "object"
        ? keysOf(text, `${prefix}${key}.`)
        : [`${prefix}${key}`],
    );

  it("has every text", () => {
    const translated = new Set(keysOf(vietnamese));

    expect(keysOf(english).filter((key) => !translated.has(key))).toEqual([]);
  });
});

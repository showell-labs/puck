import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Config, Plugin } from "../../../types";
import "@testing-library/jest-dom";
import {
  PUCK_STYLE_ID_ATTRIBUTE,
  PUCK_STYLE_IDS,
  PUCK_STYLE_SOURCE_ATTRIBUTE,
  PUCK_STYLE_SOURCE_VALUE,
  useInjectIframeCss,
} from "../../../lib/use-inject-css";
import { shouldMirrorStyleElement } from "../../AutoFrame";

jest.mock("../styles.module.css");
jest.mock("@dnd-kit/react");

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false, // default → desktop
    media: query,
    onchange: null,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    addListener: jest.fn(), // ⬅️ legacy APIs some libs still call
    removeListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }),
});

const originalConsoleError = console.error;
const consoleErrorSpy = jest
  .spyOn(console, "error")
  .mockImplementation((...args: unknown[]) => {
    if (
      args.some((arg) => String(arg).includes("Could not parse CSS stylesheet"))
    ) {
      return;
    }

    originalConsoleError(...(args as Parameters<typeof console.error>));
  });

jest.mock("@dnd-kit/react", () => {
  const original = jest.requireActual("@dnd-kit/react");
  return {
    ...original,
    // Provider becomes a no-op wrapper
    DragDropProvider: ({ children }: { children: React.ReactNode }) => (
      <>{children}</>
    ),

    // Hooks return dummy objects so destructuring works
    useDroppable: () => ({
      ref: () => undefined,
      setNodeRef: () => undefined,
      isOver: false,
    }),
    useDraggable: () => ({
      attributes: {},
      listeners: {},
      setNodeRef: () => undefined,
      isDragging: false,
    }),
  };
});

class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(global as any).ResizeObserver = ResizeObserver;

type PuckInternal = {
  appStore: AppStoreApi;
};

const getInternal = () => {
  return (window as any).__PUCK_INTERNAL_DO_NOT_USE as PuckInternal;
};

import { Puck } from "../index";
import { AppStoreApi } from "../../../store";

describe("Puck", () => {
  const componentARender = jest.fn(() => null);
  const componentBRender = jest.fn(() => null);
  const rootRender = jest.fn(() => null);

  const config: Config<{}> = {
    root: {
      render: ({ children }) => {
        rootRender();
        return <div>Root{children}</div>;
      },
    },
    components: {
      componentA: {
        render: () => {
          componentARender();
          return <div>Component A</div>;
        },
      },
      componentB: {
        render: () => {
          componentBRender();
          return <div>Component A</div>;
        },
      },
    },
  };

  afterEach(() => {
    cleanup();
    rootRender.mockClear();
    componentARender.mockClear();
    componentBRender.mockClear();
    document
      .querySelectorAll(
        `[${PUCK_STYLE_SOURCE_ATTRIBUTE}="${PUCK_STYLE_SOURCE_VALUE}"]`
      )
      .forEach((el) => el.remove());
    document.querySelectorAll("[data-test-style]").forEach((el) => el.remove());
  });

  afterAll(() => {
    consoleErrorSpy.mockRestore();
  });

  // flush any queued state updates
  const flush = () => act(async () => {});

  it("root renders", async () => {
    render(<Puck config={config} data={{}} iframe={{ enabled: false }} />);

    await flush();

    expect(rootRender).toHaveBeenCalled();
    expect(screen.getByText("Root")).toBeInTheDocument();
  });

  it("should generate the correct state on mount", async () => {
    render(<Puck config={config} data={{}} iframe={{ enabled: false }} />);

    await flush();

    const { appStore } = getInternal();

    expect(appStore.getState()).toMatchSnapshot();
  });

  it("creates a new store every time it is mounted", async () => {
    const { container } = render(
      <>
        <Puck config={config} data={{}} iframe={{ enabled: false }} />
        <Puck config={config} data={{}} iframe={{ enabled: false }} />
      </>
    );

    await flush();

    const ids = Array.from(container.querySelectorAll("div.Puck"))
      .map((el) => el.id)
      .filter(Boolean);

    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  it("applies min-content height to a plugin selected on mount", async () => {
    const previousMatchMedia = window.matchMedia;

    window.matchMedia = jest.fn((query: string) => ({
      ...previousMatchMedia(query),
      matches: true,
    }));

    const plugin: Plugin = {
      name: "custom",
      render: () => <div>Custom plugin</div>,
      mobilePanelHeight: "min-content",
    };

    try {
      render(
        <Puck
          config={config}
          data={{}}
          iframe={{ enabled: false }}
          plugins={[plugin]}
          ui={{ plugin: { current: "custom" } }}
        />
      );

      await flush();

      expect(screen.getByText("Custom plugin")).toBeInTheDocument();
      expect(screen.queryByTitle("maximize")).not.toBeInTheDocument();
    } finally {
      window.matchMedia = previousMatchMedia;
    }
  });

  it("should index slots on mount", async () => {
    render(
      <Puck
        config={{
          root: {
            fields: {
              content: { type: "slot" },
            },
          },
          components: {},
        }}
        data={{
          root: {
            props: {
              content: [],
            },
          },
        }}
        iframe={{ enabled: false }}
      />
    );

    await flush();

    const { appStore } = getInternal();

    expect(appStore.getState().state.indexes).toMatchInlineSnapshot(`
      {
        "nodes": {
          "root": {
            "data": {
              "props": {
                "content": [],
                "id": "root",
              },
              "type": "root",
            },
            "flatData": {
              "props": {
                "content": null,
                "id": "root",
              },
              "type": "root",
            },
            "parentId": null,
            "path": [],
            "zone": "",
          },
        },
        "zones": {
          "root:content": {
            "contentIds": [],
            "type": "slot",
          },
          "root:default-zone": {
            "contentIds": [],
            "type": "root",
          },
        },
      }
    `);
  });

  it("injects the default ui styles once per document", async () => {
    const { unmount } = render(
      <>
        <Puck config={config} data={{}} iframe={{ enabled: false }} />
        <Puck config={config} data={{}} iframe={{ enabled: false }} />
      </>
    );

    await flush();

    expect(
      document.head.querySelectorAll(
        `[${PUCK_STYLE_ID_ATTRIBUTE}="${PUCK_STYLE_IDS.uiDefault}"]`
      )
    ).toHaveLength(1);

    unmount();
    await flush();

    expect(
      document.head.querySelectorAll(
        `[${PUCK_STYLE_ID_ATTRIBUTE}="${PUCK_STYLE_IDS.uiDefault}"]`
      )
    ).toHaveLength(0);
  });

  it("marks puck-owned styles as non-mirrorable", () => {
    const hostStyle = document.createElement("style");
    hostStyle.textContent = ".external-sync-target { background: tomato; }";

    const puckStyle = document.createElement("style");
    puckStyle.textContent = ".puck-ui { color: black; }";
    puckStyle.setAttribute(
      PUCK_STYLE_SOURCE_ATTRIBUTE,
      PUCK_STYLE_SOURCE_VALUE
    );

    expect(shouldMirrorStyleElement(hostStyle)).toBe(true);
    expect(shouldMirrorStyleElement(puckStyle)).toBe(false);
  });

  it("injects iframe interaction styles into a target document", async () => {
    const targetDocument = document.implementation.createHTMLDocument("iframe");

    const InjectIframeStyles = () => {
      useInjectIframeCss(targetDocument);

      return null;
    };

    render(<InjectIframeStyles />);
    await flush();

    const interactionStyle = targetDocument.head.querySelector(
      `[${PUCK_STYLE_ID_ATTRIBUTE}="${PUCK_STYLE_IDS.iframeInteractions}"]`
    );

    expect(interactionStyle).not.toBeNull();
    expect(interactionStyle?.getAttribute(PUCK_STYLE_SOURCE_ATTRIBUTE)).toBe(
      PUCK_STYLE_SOURCE_VALUE
    );
  });

  it("exposes the preview mode on the canvas entry element", async () => {
    render(<Puck config={config} data={{}} iframe={{ enabled: false }} />);

    await flush();

    const entry = document.querySelector("[data-puck-entry]");

    expect(entry?.getAttribute("data-puck-preview-mode")).toBe("edit");

    const { appStore } = getInternal();

    act(() => {
      appStore
        .getState()
        .dispatch({ type: "setUi", ui: { previewMode: "interactive" } });
    });

    await flush();

    expect(entry?.getAttribute("data-puck-preview-mode")).toBe("interactive");
  });

  it("preserves slot custom wrappers during async resolve loading and after completion", async () => {
    jest.useFakeTimers();

    try {
      let resolveParentData: (() => void) | null = null;

      const parentResolveData = jest.fn(
        async () =>
          await new Promise<{ props: Record<string, never> }>((resolve) => {
            resolveParentData = () => resolve({ props: {} });
          })
      );

      const CarouselScrollView = ({
        children,
        ...props
      }: {
        children: React.ReactNode;
      }) => (
        <section {...props} data-testid="carousel-scroll-view">
          {children}
        </section>
      );

      const loadingConfig: Config = {
        root: {
          render: ({ children }) => <div>{children}</div>,
        },
        components: {
          Parent: {
            fields: {
              items: { type: "slot" },
            },
            resolveData: parentResolveData,
            render: ({ items: Items }: any) => (
              <Items as={CarouselScrollView} className="carousel-slot" />
            ),
          },
          Child: {
            fields: {
              title: {
                type: "object",
                objectFields: { text: { type: "text" } },
              },
            },
            // Reads a nested prop, so flattened props would render nothing
            render: ({ title }: any) => <div>{title?.text}</div>,
          },
        },
      };

      render(
        <Puck
          config={loadingConfig}
          data={{
            content: [
              {
                type: "Parent",
                props: {
                  id: "Parent-1",
                  items: [
                    {
                      type: "Child",
                      props: { id: "Child-1", title: { text: "Child" } },
                    },
                  ],
                },
              },
            ],
          }}
          iframe={{ enabled: false }}
        />
      );

      await act(async () => {
        jest.advanceTimersByTime(0);
      });
      await flush();

      expect(parentResolveData).toHaveBeenCalledTimes(1);

      const wrapper = screen.getByTestId("carousel-scroll-view");
      expect(wrapper).toHaveAttribute("data-puck-dropzone");
      expect(within(wrapper).getByText("Child")).toBeInTheDocument();

      await act(async () => {
        jest.advanceTimersByTime(60);
      });

      await waitFor(() => {
        const loadingWrapper = screen.getByTestId("carousel-scroll-view");
        expect(loadingWrapper).not.toHaveAttribute("data-puck-dropzone");
      });

      // While loading, the slot keeps both its wrapper props and its children
      const loadingWrapper = screen.getByTestId("carousel-scroll-view");
      expect(loadingWrapper).toHaveClass("carousel-slot");
      expect(within(loadingWrapper).getByText("Child")).toBeInTheDocument();

      await act(async () => {
        resolveParentData?.();
      });

      await flush();

      await waitFor(() => {
        const resolvedWrapper = screen.getByTestId("carousel-scroll-view");
        expect(resolvedWrapper).toHaveAttribute("data-puck-dropzone");
      });
      expect(
        within(screen.getByTestId("carousel-scroll-view")).getByText("Child")
      ).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it("renders nested slot children while the parent is loading", async () => {
    jest.useFakeTimers();

    try {
      let resolveParentData: (() => void) | null = null;

      const nestedConfig: Config = {
        root: {
          render: ({ children }) => <div>{children}</div>,
        },
        components: {
          Parent: {
            fields: { items: { type: "slot" } },
            resolveData: async () =>
              await new Promise<{ props: Record<string, never> }>((resolve) => {
                resolveParentData = () => resolve({ props: {} });
              }),
            render: ({ items: Items }: any) => (
              <Items data-testid="parent-slot" />
            ),
          },
          Box: {
            fields: { children: { type: "slot" } },
            render: ({ children: Children }: any) => <Children />,
          },
          Child: {
            fields: {
              title: {
                type: "object",
                objectFields: { text: { type: "text" } },
              },
            },
            render: ({ title }: any) => <div>{title?.text}</div>,
          },
        },
      };

      render(
        <Puck
          config={nestedConfig}
          data={{
            content: [
              {
                type: "Parent",
                props: {
                  id: "Parent-1",
                  items: [
                    {
                      type: "Box",
                      props: {
                        id: "Box-1",
                        children: [
                          {
                            type: "Child",
                            props: {
                              id: "Child-1",
                              title: { text: "Grandchild" },
                            },
                          },
                        ],
                      },
                    },
                  ],
                },
              },
            ],
          }}
          iframe={{ enabled: false }}
        />
      );

      await act(async () => {
        jest.advanceTimersByTime(0);
      });
      await flush();

      expect(screen.getByText("Grandchild")).toBeInTheDocument();

      await act(async () => {
        jest.advanceTimersByTime(60);
      });

      // Parent is loading, so its slot renders through the read-only path
      await waitFor(() => {
        expect(screen.getByTestId("parent-slot")).not.toHaveAttribute(
          "data-puck-dropzone"
        );
      });
      expect(screen.getByText("Grandchild")).toBeInTheDocument();

      await act(async () => {
        resolveParentData?.();
      });
      await flush();

      expect(screen.getByText("Grandchild")).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it("renders read-only slots inside array fields with nested props", async () => {
    const arrayConfig: Config = {
      root: {
        render: ({ children }) => <div>{children}</div>,
      },
      components: {
        List: {
          fields: {
            rows: {
              type: "array",
              arrayFields: { content: { type: "slot" } },
            },
          },
          render: ({ rows }: any) => (
            <div>
              {rows.map(({ content: Content }: any, i: number) => (
                <Content key={i} data-testid={`row-${i}`} />
              ))}
            </div>
          ),
        },
        Child: {
          fields: {
            title: {
              type: "object",
              objectFields: { text: { type: "text" } },
            },
          },
          render: ({ title }: any) => <div>{title?.text}</div>,
        },
      },
    };

    render(
      <Puck
        config={arrayConfig}
        data={{
          content: [
            {
              type: "List",
              props: {
                id: "List-1",
                rows: [
                  {
                    content: [
                      {
                        type: "Child",
                        props: { id: "Child-1", title: { text: "Row child" } },
                      },
                    ],
                  },
                ],
              },
              readOnly: { "rows[*].content": true },
            },
          ],
        }}
        iframe={{ enabled: false }}
      />
    );

    await flush();

    // Read-only slot renders through the read-only path, with nested props intact
    const row = await screen.findByTestId("row-0");
    expect(row).not.toHaveAttribute("data-puck-dropzone");
    expect(within(row).getByText("Row child")).toBeInTheDocument();
  });

  it("marks the canvas entry as non-translatable so browser translation can't break drag-and-drop", async () => {
    // Browser translators (e.g. Google Translate) wrap text nodes in <font>
    // elements, which desyncs React's fiber tree and throws removeChild /
    // insertBefore NotFoundErrors when a drag reconciles the DOM. translate="no"
    // (inherited) plus the legacy notranslate class opt the canvas subtree out.
    render(<Puck config={config} data={{}} iframe={{ enabled: false }} />);

    await flush();

    const entry = document.querySelector("[data-puck-entry]");

    expect(entry?.getAttribute("translate")).toBe("no");
    expect(entry?.classList.contains("notranslate")).toBe(true);
  });

  it("marks the editor chrome root as non-translatable so browser translation can't break chrome re-renders", async () => {
    // The whole editor UI is React-controlled; a translator rewriting its DOM
    // (wrapping text in <font>) desyncs React and crashes keyed-list re-renders
    // like Breadcrumbs (insertBefore NotFoundError). translate="no" is inherited,
    // so marking the root opts the entire chrome out in one place. See PUCK-569.
    const { container } = render(
      <Puck config={config} data={{}} iframe={{ enabled: false }} />
    );

    await flush();

    const root = container.querySelector("div.Puck");

    expect(root?.getAttribute("translate")).toBe("no");
    expect(root?.classList.contains("notranslate")).toBe(true);
  });
});

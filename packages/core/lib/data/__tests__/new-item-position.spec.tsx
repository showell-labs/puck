import { Config, Fields } from "../../../types";
import { NodeIndex, PuckNodeData } from "../../../types/Internal";
import { getSlotField } from "../get-slot-field";

// Fork test: DragDropContext finds a slot's `newItemPosition` with this lookup.
const getNewItemPosition = (zone: string, config: Config, nodes: NodeIndex) => {
  const field = getSlotField(zone, config, nodes);

  return field?.type === "slot" ? field.newItemPosition : undefined;
};

const fields: Fields = {
  items: { type: "slot", newItemPosition: "end" },
  plainSlot: { type: "slot" },
  plainText: { type: "text" },
  object: {
    type: "object",
    objectFields: {
      nestedSlot: { type: "slot", newItemPosition: "start" },
    },
  },
  list: {
    type: "array",
    arrayFields: {
      nestedSlot: { type: "slot", newItemPosition: "end" },
      nestedObject: {
        type: "object",
        objectFields: {
          nestedSlot: { type: "slot", newItemPosition: "start" },
        },
      },
    },
  },
};

const config: Config = {
  components: { Parent: { fields, render: () => <div /> } },
  root: { fields },
};

const node = (type: string) =>
  ({ data: { type, props: { id: type } } } as PuckNodeData);

const nodes: NodeIndex = { "parent-1": node("Parent"), root: node("root") };

describe("newItemPosition slot field lookup", () => {
  it.each([
    ["parent-1:items", "end"],
    ["parent-1:object.nestedSlot", "start"],
    ["parent-1:list[0].nestedSlot", "end"],
    ["parent-1:list[1].nestedObject.nestedSlot", "start"],
    ["root:items", "end"],
    ["root:object.nestedSlot", "start"],
  ])("finds the position of slot zone %s", (zone, position) => {
    expect(getNewItemPosition(zone, config, nodes)).toBe(position);
  });

  it.each([
    "parent-1:plainSlot",
    "parent-1:plainText",
    "parent-1:does.not.exist",
    "parent-1:zone-name",
    "root:default-zone",
    "parent-1",
    "",
  ])("finds no position for zone %s", (zone) => {
    expect(getNewItemPosition(zone, config, nodes)).toBeUndefined();
  });
});

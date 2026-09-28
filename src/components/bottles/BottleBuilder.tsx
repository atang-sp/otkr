"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BottleFieldSchema, FieldType } from "./BottleRenderer";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

interface BottleBuilderProps {
  initialSchema?: BottleFieldSchema[];
  onSave: (schema: BottleFieldSchema[]) => void;
  isSaving?: boolean;
}

function SortableFieldItem({
  field,
  index,
  updateField,
  removeField,
  moveField,
  totalLength,
}: {
  field: BottleFieldSchema;
  index: number;
  updateField: (index: number, updates: Partial<BottleFieldSchema>) => void;
  removeField: (index: number) => void;
  moveField: (index: number, direction: "up" | "down") => void;
  totalLength: number;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: field.fieldId });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : 1,
    position: "relative" as const,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`p-4 border rounded-lg bg-zinc-50 dark:bg-zinc-900 ${
        isDragging ? "opacity-50" : ""
      }`}
    >
      <div className="absolute top-2 right-2 flex gap-1 items-center">
        <div {...attributes} {...listeners} className="cursor-grab mr-2 px-2 text-zinc-400 hover:text-zinc-600">
          ☰
        </div>
        <Button size="sm" variant="ghost" onClick={() => moveField(index, "up")} disabled={index === 0}>
          ↑
        </Button>
        <Button size="sm" variant="ghost" onClick={() => moveField(index, "down")} disabled={index === totalLength - 1}>
          ↓
        </Button>
        <Button size="sm" variant="destructive" onClick={() => removeField(index)}>
          ✕
        </Button>
      </div>

      <div className="space-y-4 pr-32">
        <div>
          <Label>Field Label</Label>
          <Input
            value={field.label}
            onChange={(e) => updateField(index, { label: e.target.value })}
            placeholder="E.g., How much do you like anime?"
            className="mt-1"
          />
        </div>

        {field.type === "slider" && (
          <div className="flex gap-4">
            <div className="flex-1">
              <Label>Min Value</Label>
              <Input
                type="number"
                value={field.min ?? 0}
                onChange={(e) => updateField(index, { min: Number(e.target.value) })}
              />
            </div>
            <div className="flex-1">
              <Label>Max Value</Label>
              <Input
                type="number"
                value={field.max ?? 100}
                onChange={(e) => updateField(index, { max: Number(e.target.value) })}
              />
            </div>
          </div>
        )}

        {field.type === "tags" && (
          <div>
            <Label>Options (Comma separated)</Label>
            <Input
              value={field.options?.join(", ") ?? ""}
              onChange={(e) =>
                updateField(index, {
                  options: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                })
              }
              placeholder="Option 1, Option 2, Option 3"
              className="mt-1"
            />
          </div>
        )}
      </div>
    </div>
  );
}

export function BottleBuilder({ initialSchema = [], onSave, isSaving = false }: BottleBuilderProps) {
  const [schema, setSchema] = useState<BottleFieldSchema[]>(initialSchema);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const addField = (type: FieldType) => {
    const newField: BottleFieldSchema = {
      fieldId: `field_${Date.now()}`,
      type,
      label: `New ${type} field`,
      ...(type === "slider" ? { min: 0, max: 100 } : {}),
      ...(type === "tags" ? { options: ["Option 1", "Option 2"] } : {}),
    };
    setSchema([...schema, newField]);
  };

  const removeField = (index: number) => {
    setSchema(schema.filter((_, i) => i !== index));
  };

  const updateField = (index: number, updates: Partial<BottleFieldSchema>) => {
    const newSchema = [...schema];
    newSchema[index] = { ...newSchema[index], ...updates };
    setSchema(newSchema);
  };

  const moveField = (index: number, direction: "up" | "down") => {
    if (direction === "up" && index > 0) {
      const newSchema = [...schema];
      [newSchema[index - 1], newSchema[index]] = [newSchema[index], newSchema[index - 1]];
      setSchema(newSchema);
    }
    if (direction === "down" && index < schema.length - 1) {
      const newSchema = [...schema];
      [newSchema[index], newSchema[index + 1]] = [newSchema[index + 1], newSchema[index]];
      setSchema(newSchema);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      setSchema((items) => {
        const oldIndex = items.findIndex((item) => item.fieldId === active.id);
        const newIndex = items.findIndex((item) => item.fieldId === over.id);
        return arrayMove(items, oldIndex, newIndex);
      });
    }
  };

  return (
    <div className="space-y-6 max-w-2xl mx-auto p-4">
      <div className="flex gap-2">
        <Button onClick={() => addField("slider")} variant="outline" type="button">
          + Add Slider
        </Button>
        <Button onClick={() => addField("tags")} variant="outline" type="button">
          + Add Tags
        </Button>
        <Button onClick={() => addField("text")} variant="outline" type="button">
          + Add Text
        </Button>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={schema.map((s) => s.fieldId)} strategy={verticalListSortingStrategy}>
          <div className="space-y-4">
            {schema.map((field, index) => (
              <SortableFieldItem
                key={field.fieldId}
                field={field}
                index={index}
                updateField={updateField}
                removeField={removeField}
                moveField={moveField}
                totalLength={schema.length}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {schema.length > 0 && (
        <div className="pt-4 border-t">
          <Button onClick={() => onSave(schema)} disabled={isSaving} className="w-full">
            {isSaving ? "Saving..." : "Save Template"}
          </Button>
        </div>
      )}
    </div>
  );
}

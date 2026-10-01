"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BottleSection } from "./bottle-grid";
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

export interface BottleBuilderSection extends BottleSection {
  id: string; // for drag and drop
}

interface BottleBuilderProps {
  initialSchema?: BottleBuilderSection[];
  onSave: (schema: BottleBuilderSection[]) => void;
  isSaving?: boolean;
}

function SortableSectionItem({
  section,
  index,
  updateSection,
  removeSection,
  moveSection,
  totalLength,
}: {
  section: BottleBuilderSection;
  index: number;
  updateSection: (index: number, updates: Partial<BottleBuilderSection>) => void;
  removeSection: (index: number) => void;
  moveSection: (index: number, direction: "up" | "down") => void;
  totalLength: number;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: section.id });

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
        <Button size="sm" variant="ghost" onClick={() => moveSection(index, "up")} disabled={index === 0}>
          ↑
        </Button>
        <Button size="sm" variant="ghost" onClick={() => moveSection(index, "down")} disabled={index === totalLength - 1}>
          ↓
        </Button>
        <Button size="sm" variant="destructive" onClick={() => removeSection(index)}>
          ✕
        </Button>
      </div>

      <div className="space-y-4 pr-32">
        <div>
          <Label>Section Name</Label>
          <Input
            value={section.section_name}
            onChange={(e) => updateSection(index, { section_name: e.target.value })}
            placeholder="e.g. Tools, Roles, Feelings"
            className="mt-1"
          />
        </div>

        <div>
          <Label>Bottles (Labels, comma separated)</Label>
          <Input
            value={section.labels.join(", ")}
            onChange={(e) =>
              updateSection(index, {
                labels: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
              })
            }
            placeholder="e.g. Hand, Paddle, Cane"
            className="mt-1"
          />
        </div>
      </div>
    </div>
  );
}

export function BottleBuilder({ initialSchema = [], onSave, isSaving = false }: BottleBuilderProps) {
  const [schema, setSchema] = useState<BottleBuilderSection[]>(
    initialSchema.map((sec, idx) => ({
      ...sec,
      id: sec.id || `section_${Date.now()}_${idx}`,
      section_name: sec.section_name || (sec as any).label || `Section ${idx + 1}`,
      labels: sec.labels || (sec as any).options || [],
    }))
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const addSection = () => {
    const newSection: BottleBuilderSection = {
      id: `section_${Date.now()}`,
      section_name: `New Section`,
      labels: ["Bottle 1", "Bottle 2"],
    };
    setSchema([...schema, newSection]);
  };

  const removeSection = (index: number) => {
    setSchema(schema.filter((_, i) => i !== index));
  };

  const updateSection = (index: number, updates: Partial<BottleBuilderSection>) => {
    const newSchema = [...schema];
    newSchema[index] = { ...newSchema[index], ...updates };
    setSchema(newSchema);
  };

  const moveSection = (index: number, direction: "up" | "down") => {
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
        const oldIndex = items.findIndex((item) => item.id === active.id);
        const newIndex = items.findIndex((item) => item.id === over.id);
        return arrayMove(items, oldIndex, newIndex);
      });
    }
  };

  return (
    <div className="space-y-6 max-w-2xl mx-auto p-4">
      <div className="flex justify-end">
        <Button onClick={addSection} variant="outline" type="button">
          + Add Section
        </Button>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={schema.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-4">
            {schema.map((section, index) => (
              <SortableSectionItem
                key={section.id}
                section={section}
                index={index}
                updateSection={updateSection}
                removeSection={removeSection}
                moveSection={moveSection}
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

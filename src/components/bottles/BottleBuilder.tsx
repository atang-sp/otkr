"use client";
import { useInterfaceText } from "@/hooks/use-interface-text";


import { useLocale } from "next-intl";
import { translate, type Locale } from "@otkr/i18n";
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
  disabled,
}: {
  section: BottleBuilderSection;
  index: number;
  updateSection: (index: number, updates: Partial<BottleBuilderSection>) => void;
  removeSection: (index: number) => void;
  moveSection: (index: number, direction: "up" | "down") => void;
  totalLength: number;
  disabled: boolean;
}) {
  const ui = useInterfaceText();

  const locale = useLocale() as Locale;
  const t = (key: string) => translate(locale, key);
  const [labelText, setLabelText] = useState(section.labels.join(", "));
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: section.id, disabled });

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
        <Button size="sm" variant="ghost" aria-label={t('Mobile.p48')} onClick={() => moveSection(index, "up")} disabled={disabled || index === 0}>
          ↑
        </Button>
        <Button size="sm" variant="ghost" aria-label={t('Parity.moveDown')} onClick={() => moveSection(index, "down")} disabled={disabled || index === totalLength - 1}>
          ↓
        </Button>
        <Button size="sm" variant="destructive" aria-label={t('Mobile.p47')} disabled={disabled} onClick={() => removeSection(index)}>
          ✕
        </Button>
      </div>

      <div className="space-y-4 pr-32">
        <div>
          <Label>{t("Mobile.p44")}</Label>
          <Input
            data-testid={`template-section-${index}`}
            maxLength={100}
            disabled={disabled}
            value={section.section_name}
            onChange={(e) => updateSection(index, { section_name: e.target.value })}
            placeholder={ui("Mobile.p44")}
            className="mt-1"
          />
        </div>

        <div>
          <Label>{t("Mobile.p45")}</Label>
          <Input
            data-testid={`template-labels-${index}`}
            disabled={disabled}
            value={labelText}
            onChange={(e) => {
              setLabelText(e.target.value);
              updateSection(index, { labels: e.target.value.split(/[,，]/).map(value => value.trim()).filter(Boolean) });
            }}
            placeholder={ui("Mobile.p45")}
            className="mt-1"
          />
        </div>
      </div>
    </div>
  );
}

export function BottleBuilder({ initialSchema = [], onSave, isSaving = false }: BottleBuilderProps) {
  const locale = useLocale() as Locale;
  const t = (key: string) => translate(locale, key);
  const [schema, setSchema] = useState<BottleBuilderSection[]>(
    initialSchema.map((sec, idx) => ({
      ...sec,
      id: sec.id || `section_init_${idx}`,
      section_name: sec.section_name || '',
      labels: sec.labels || [],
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
      section_name: "",
      labels: [],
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
        <Button onClick={addSection} disabled={isSaving} variant="outline" type="button">
          {t("Mobile.p46")}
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
                disabled={isSaving}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {schema.length > 0 && (
        <div className="pt-4 border-t">
          <Button onClick={() => onSave(schema)} disabled={isSaving} className="w-full">
            {isSaving ? t("Profile.saving") : t("Mobile.p41")}
          </Button>
        </div>
      )}
    </div>
  );
}

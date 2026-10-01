export function validateBottleAnswers(schema: any[], answers: any): string[] {
  const validationErrors: string[] = [];

  for (const field of schema) {
    const val = answers[field.fieldId || field.section_name];
    if (val === undefined || val === null) {
      validationErrors.push(`Missing required field: ${field.fieldId || field.section_name}`);
      continue;
    }

    switch (field.type) {
      case "slider":
        if (typeof val !== "number") {
          validationErrors.push(`Field ${field.fieldId || field.section_name} must be a number`);
        } else if (
          (field.min !== undefined && val < field.min) ||
          (field.max !== undefined && val > field.max)
        ) {
          validationErrors.push(`Field ${field.fieldId || field.section_name} is out of range`);
        }
        break;
      case "text":
        if (typeof val !== "string") {
          validationErrors.push(`Field ${field.fieldId || field.section_name} must be a string`);
        }
        break;
      case "tags":
        if (!Array.isArray(val)) {
          validationErrors.push(`Field ${field.fieldId || field.section_name} must be an array of strings`);
        } else if (field.options) {
          const invalidTags = val.filter((t: string) => !field.options.includes(t));
          if (invalidTags.length > 0) {
            validationErrors.push(`Field ${field.fieldId || field.section_name} contains invalid options: ${invalidTags.join(", ")}`);
          }
        }
        break;
    }
  }

  return validationErrors;
}

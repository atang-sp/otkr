const newSections = [
  {
    "section_name": "degree",
    "labels": ["degree_light", "degree_mild", "degree_moderate", "degree_heavy", "degree_severe"]
  },
  {
    "section_name": "type",
    "labels": ["type_practice", "type_discipline", "type_roleplay", "type_bondage", "type_joyful", "type_warm", "type_serious"]
  },
  {
    "section_name": "body_parts",
    "labels": ["part_buttocks", "part_cleft", "part_thigh_back", "part_thigh_front", "part_calf", "part_palm", "part_sole", "part_back", "part_chest", "part_face"]
  },
  {
    "section_name": "tools",
    "labels": ["tool_hand", "tool_ruler", "tool_leather", "tool_cane", "tool_paddle", "tool_rubber", "tool_acrylic", "tool_hairbrush", "tool_flogger", "tool_bullwhip", "tool_crop", "tool_cable", "tool_jump_rope"]
  },
  {
    "section_name": "postures",
    "labels": ["posture_otk", "posture_flat", "posture_kneeling", "posture_desk", "posture_stand_wall", "posture_stand_leg", "posture_diaper"]
  },
  {
    "section_name": "atmosphere",
    "labels": ["atmos_ritual", "atmos_shame", "atmos_oppressive", "atmos_secure", "atmos_controlling", "atmos_insecure", "atmos_submissive"]
  },
  {
    "section_name": "additional",
    "labels": ["add_stand", "add_kneel", "add_reflection", "add_copy", "add_ginger", "add_expose", "add_toys", "add_spank_pussy", "add_spank_asshole"]
  },
  {
    "section_name": "others",
    "labels": ["other_aftercare", "other_beg", "other_multiplayer", "other_punish_period", "other_formal", "other_cosplay", "other_reheat", "other_diary"]
  }
];

const sql = `
UPDATE public.bottle_templates 
SET 
  title = 'bottle_title',
  description = 'bottle_desc',
  sections = '${JSON.stringify(newSections)}'::jsonb 
WHERE creator_id IS NULL;
`;

console.log(sql.trim());

export interface DataConflict {
  id: string;
  entity_type: string;
  entity_id: string;
  entity_name?: string;
  field_name: string;
  value_1: unknown;
  value_2: unknown;
  provider_1?: string;
  provider_2?: string;
  resolved_value?: unknown;
  resolved_provider?: string;
  status: string;
  resolved_at?: string;
  resolved_by?: string;
  notes?: string;
  created_at?: string;
}

export function isImageUrl(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  const str = val.trim().toLowerCase();
  return (
    (str.startsWith('http://') || str.startsWith('https://')) &&
    (str.includes('.png') ||
      str.includes('.jpg') ||
      str.includes('.jpeg') ||
      str.includes('.webp') ||
      str.includes('.svg') ||
      str.includes('steamcdn') ||
      str.includes('opendota') ||
      str.includes('stratz') ||
      str.includes('cloudflare') ||
      str.includes('image'))
  );
}

export function getConflictGuidance(conflict: DataConflict): {
  title: string;
  explanation: string;
  recommendation: string;
} {
  const field = conflict.field_name.toLowerCase();
  const entityTitle = conflict.entity_name
    ? `"${conflict.entity_name}"`
    : `${conflict.entity_type} #${conflict.entity_id}`;

  if (field.includes('logo') || field.includes('avatar') || field.includes('image')) {
    return {
      title: 'Logo / Image Discrepancy',
      explanation: `Both data providers supplied different image URLs for ${entityTitle}. Check the visual thumbnails below to verify which logo is active, high-resolution, or not broken.`,
      recommendation:
        'Compare the image previews. If one link fails to load or is outdated, accept the working one.',
    };
  }

  if (field === 'name' || field === 'real_name') {
    return {
      title: 'Name / Spelling Mismatch',
      explanation: `Differing names found for ${entityTitle}. One source may include sponsor prefixes, legacy nicknames, or alternate language spelling.`,
      recommendation: 'Choose the official current competitive nickname or standard English spelling.',
    };
  }

  if (field === 'tag') {
    return {
      title: 'Team Tag Difference',
      explanation: `Different abbreviation tags provided for ${entityTitle}.`,
      recommendation: 'Pick the official tournament ticker/tag currently used by the team.',
    };
  }

  if (field.includes('team_id')) {
    return {
      title: 'Team Roster Affiliation',
      explanation: `The providers disagree on which team ${entityTitle} belongs to. This usually indicates a recent roster change or stand-in match.`,
      recommendation: 'Verify the player’s most recent official roster announcement.',
    };
  }

  if (field.includes('role') || field.includes('position')) {
    return {
      title: 'Role / Position Classification',
      explanation: `Providers have classified ${entityTitle}'s primary in-game position differently (e.g. Core vs Support, or Position 1 vs Position 2).`,
      recommendation: 'Pick the position the player predominantly plays in the current patch or tournament.',
    };
  }

  return {
    title: `Discrepancy on '${conflict.field_name}'`,
    explanation: `Providers have conflicting values for ${entityTitle}'s ${conflict.field_name} attribute.`,
    recommendation: 'Review both provider records and choose the more accurate or updated one.',
  };
}

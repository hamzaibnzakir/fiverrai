// ─────────────────────────────────────────────────────────────────────────
// Brainbox Gig AI — JSON schemas for structured outputs.
//
// Every JSON-returning generation sends one of these, so Claude
// (output_config.format) and Groq (response_format, strict) are
// constrained to valid JSON of the right shape. That removes the old
// "could not parse — retrying" round-trips, which were the single biggest
// source of wasted tokens and waiting.
//
// Written to the intersection of both providers' rules: every object has
// additionalProperties:false and lists every property as required; no
// maxItems/maxLength/minimum (Claude rejects those) — lengths and counts
// are still stated in the prompt and enforced in code after parsing.
// ─────────────────────────────────────────────────────────────────────────

var FAI_SCHEMAS = (() => {
  const str = { type: 'string' };
  const strArr = { type: 'array', items: str };
  const obj = (properties) => ({
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  });
  const wrap = (name, schema) => ({ name, schema });

  const pkg = obj({ name: str, description: str, price: { type: 'number' } });

  return {
    packages: wrap('gig_packages', obj({ basic: pkg, standard: pkg, premium: pkg })),

    description: wrap('gig_description', obj({
      hook: str, intro: str, develop: strArr, why: strArr,
      scope: str, closing: str, cta: str,
    })),

    faqs: wrap('gig_faqs', obj({
      faqs: { type: 'array', items: obj({ question: str, answer: str }) },
    })),

    requirements: wrap('gig_requirements', obj({
      requirements: { type: 'array', items: obj({ question: str, required: { type: 'boolean' } }) },
    })),

    tags: wrap('gig_tags', obj({ tags: strArr })),

    imagePrompt: wrap('thumbnail_content', obj({
      line1: str, line2: str, subtitle: str, icons: strArr, features: strArr, cta: str,
      tone: { type: 'string', enum: ['bold', 'corporate', 'playful', 'elegant', 'minimal', 'presenter'] },
    })),

    workExp: wrap('work_experience', obj({
      title: str, company: str, currentlyWorking: { type: 'boolean' }, description: str,
    })),

    skills: wrap('profile_skills', obj({ skills: strArr })),

    strategy: wrap('gig_strategy', obj({
      buyer: str, pain: str, promise: str, primaryKeyword: str, secondaryKeywords: strArr,
      angle: str, proof: strArr, tone: str,
      tierScope: obj({ basic: str, standard: str, premium: str }),
      priceAnchors: obj({ basic: { type: 'number' }, standard: { type: 'number' }, premium: { type: 'number' } }),
      deliveryDays: obj({ basic: { type: 'number' }, standard: { type: 'number' }, premium: { type: 'number' } }),
      avoid: strArr,
    })),

    about: wrap('profile_about', obj({ about: str })),

    cv: wrap('freelance_cv', obj({
      profile: str, coreServices: strArr, technicalSkills: strArr,
      experienceHeading: str, experienceSummary: str,
      serviceExpertise: { type: 'array', items: obj({ category: str, description: str }) },
      strengths: strArr, toolsPlatforms: strArr,
      education: str, languages: str, availability: str,
    })),
  };
})();

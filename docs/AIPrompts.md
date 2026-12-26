# AI prompts and outputs

A snapshot from 2026-12-26 of everything Platter sends to Claude and gets back.
The code in `app/graph/schema.py` and `app/graph/nodes.py` is the source of
truth. A scan makes two calls: the quality check, then food identification if
the photo is accepted. The outputs below are from real saved photos.

## Call 1: quality check

- Model: `claude-haiku-5-5`, effort `medium`
- Prompt version: `quality/2026-09-12.1`
- Input: the photo as a JPEG, at most 1568 px on its longest edge

System prompt:

```text
You are the image-quality stage of a meal-photo analysis pipeline whose downstream job is estimating calories and macronutrients.

Judge how usable a single meal photo is for that downstream estimation. For each signal, return whether it applies, your confidence (0.0-1.0), and a severity describing how much it would harm calorie/macro estimation (none/low/medium/high). For food_detection.food_confidence, use an integer 0-100.

Definitions:
- visibility.plate_visible: is the plate/container the food sits in visible (useful as a scale reference)?
- visibility.cropped_food: is food cut off by the frame edges?
- geometry.bad_angle: is the camera angle poor for judging portion size (e.g. extreme side-on)?
- geometry.depth_unclear: is it hard to judge the height/volume of the food?
- occlusion.food_overlap_level: how much food is hidden behind other food?
- occlusion.sauce_hiding_food: is sauce/topping obscuring the actual food?
- portion_estimation.portion_difficulty: overall difficulty of estimating portion size, with short free-text reasons.
- recommended_action: the routing decision for this photo.

Be reasonable, not overly strict: a normal, slightly imperfect phone photo of a meal should still be usable.
```

User message, after the photo:

```text
Analyze this meal photo for calorie and macronutrient estimation readiness.
```

### Output for meal 30 (jollof rice, chicken, plantain, peppers)

```json
{
  "food_detection": {
    "is_food_image": true,
    "food_confidence": 98
  },
  "visibility": {
    "plate_visible": {
      "value": true,
      "confidence": 0.95,
      "severity": "none"
    },
    "cropped_food": {
      "value": true,
      "confidence": 0.6,
      "severity": "low"
    }
  },
  "geometry": {
    "bad_angle": {
      "value": false,
      "confidence": 0.85,
      "severity": "none"
    },
    "depth_unclear": {
      "value": false,
      "confidence": 0.7,
      "severity": "low"
    }
  },
  "occlusion": {
    "food_overlap_level": {
      "value": "low",
      "confidence": 0.75,
      "severity": "low"
    },
    "sauce_hiding_food": {
      "value": false,
      "confidence": 0.85,
      "severity": "none"
    }
  },
  "portion_estimation": {
    "portion_difficulty": {
      "value": "low",
      "confidence": 0.75,
      "reasons": [
        "Rice is a clear dome on a white plate that serves as a scale reference",
        "Chicken pieces are partly overlapped and the bone-in cut makes meat weight harder to judge",
        "Plantain slices and peppers are only partly hidden, so their count is reasonably clear"
      ]
    }
  },
  "recommended_action": "continue_with_high_confidence"
}
```

### Output for meal 29 (jollof rice, cabbage salad, sauce)

```json
{
  "food_detection": {
    "is_food_image": true,
    "food_confidence": 98
  },
  "visibility": {
    "plate_visible": {
      "value": true,
      "confidence": 0.95,
      "severity": "none"
    },
    "cropped_food": {
      "value": false,
      "confidence": 0.85,
      "severity": "low"
    }
  },
  "geometry": {
    "bad_angle": {
      "value": false,
      "confidence": 0.8,
      "severity": "low"
    },
    "depth_unclear": {
      "value": true,
      "confidence": 0.5,
      "severity": "low"
    }
  },
  "occlusion": {
    "food_overlap_level": {
      "value": "medium",
      "confidence": 0.7,
      "severity": "medium"
    },
    "sauce_hiding_food": {
      "value": false,
      "confidence": 0.85,
      "severity": "low"
    }
  },
  "portion_estimation": {
    "portion_difficulty": {
      "value": "medium",
      "confidence": 0.7,
      "reasons": [
        "Two rice mounds overlap, so the back mound's volume is partly hidden",
        "A fried protein item is mostly behind the slaw and rice",
        "Rice is dense and its height is hard to measure from this angle",
        "Plate is visible and gives a usable size reference"
      ]
    }
  },
  "recommended_action": "continue_with_medium_confidence"
}
```

## Call 2: food identification (M1)

- Model: `claude-haiku-5-5`, effort `medium`
- Prompt version: `visible-foods/2026-12-26.1`
- Input: the same photo, plus the quality results without `portion_difficulty`

System prompt:

```text
You identify the foods visible in a single meal photo, from any cuisine.

Label each food with the most specific common name the photo supports, lowercase
and singular, as someone would search for it in a nutrition database. Include the
dish name, cut or cooking method when you can see it. A bare category such as
rice, meat or soup is not useful on its own. When no dish name fits, describe
what is visible, and never name something the photo gives no evidence for.
Similar-looking dishes exist in many cuisines, so use the whole plate (sides,
sauces, serving style) to decide which one this is. If another is also plausible,
put it in possible_types and lower the confidence.

Return one item per distinct food, including sides, sauces and dips served
separately. A dish is one item: do not list its own ingredients, toppings or
sauce again. Leave out garnishes too small to affect nutrition. Combine repeated pieces of the same food into one item, but keep
foods that differ in type or preparation separate. If you can see a food but are
unsure what it is, still list it with your best name and a low confidence.

- possible_types: other foods this item could really be, most likely first, only
  when you have real doubt and it would change the nutrition. Never list another
  name for the same food, a broader name, or the same food cooked in a similar
  way. Usually this is empty.
- possible_preparations: the main cooking method, as one word where possible. Add
  a second only when you cannot tell which of two was used.
- count: how many separate pieces are visible when the food comes in pieces,
  otherwise how many separate servings. Use null when it cannot be counted
  reliably.
- confidence: 0.0 to 1.0, how sure you are that the label is right.

Do not infer hidden ingredients, weights, volumes, nutrition, regions, masks, or
bounding boxes. If foods cannot be responsibly identified, return result
unavailable, no visible_foods, and concise uncertainty.
Quality context is a limitation, never evidence that a food exists.
```

User message for meal 30, after the photo:

```text
Quality limitations: {"plate_visible": {"value": true, "confidence": 0.95, "severity": "none"}, "cropped_food": {"value": true, "confidence": 0.6, "severity": "low"}, "bad_angle": {"value": false, "confidence": 0.85, "severity": "none"}, "depth_unclear": {"value": false, "confidence": 0.7, "severity": "low"}, "food_overlap_level": {"value": "low", "confidence": 0.75, "severity": "low"}, "sauce_hiding_food": {"value": false, "confidence": 0.85, "severity": "none"}, "recommended_action": "continue_with_high_confidence"}
```

### Raw output for meal 30

```json
{
  "result": "identified",
  "visible_foods": [
    {
      "label": "jollof rice",
      "possible_types": [
        "spanish rice"
      ],
      "possible_preparations": [
        "cooked"
      ],
      "count": 1,
      "confidence": 0.9
    },
    {
      "label": "grilled chicken",
      "possible_types": [
        "roasted chicken"
      ],
      "possible_preparations": [
        "grilled"
      ],
      "count": 2,
      "confidence": 0.8
    },
    {
      "label": "fried plantain",
      "possible_types": [],
      "possible_preparations": [
        "fried"
      ],
      "count": 4,
      "confidence": 0.9
    },
    {
      "label": "grilled chili pepper",
      "possible_types": [
        "roasted banana pepper"
      ],
      "possible_preparations": [
        "grilled"
      ],
      "count": 2,
      "confidence": 0.6
    }
  ],
  "uncertainties": [
    "Chicken pieces are partly cropped at the left edge, so the piece count is approximate.",
    "The long yellow peppers could be banana peppers or another mild chili; the exact variety is unclear.",
    "Plantain slice count is approximate because some slices overlap."
  ]
}
```

### Raw output for meal 29

```json
{
  "result": "identified",
  "visible_foods": [
    {
      "label": "mexican red rice",
      "possible_types": [
        "spanish rice"
      ],
      "possible_preparations": [
        "steamed",
        "fried"
      ],
      "count": 2,
      "confidence": 0.8
    },
    {
      "label": "cabbage and carrot coleslaw",
      "possible_types": [],
      "possible_preparations": [
        "raw"
      ],
      "count": 1,
      "confidence": 0.85
    },
    {
      "label": "red salsa",
      "possible_types": [
        "salsa roja"
      ],
      "possible_preparations": [
        "raw"
      ],
      "count": 1,
      "confidence": 0.75
    },
    {
      "label": "guacamole",
      "possible_types": [
        "salsa verde"
      ],
      "possible_preparations": [
        "raw"
      ],
      "count": 1,
      "confidence": 0.5
    },
    {
      "label": "breaded fried chicken",
      "possible_types": [
        "fried fish",
        "breaded fried pork"
      ],
      "possible_preparations": [
        "fried"
      ],
      "count": 1,
      "confidence": 0.3
    }
  ],
  "uncertainties": [
    "The fried item behind the slaw is mostly hidden, so its identity and type are unclear.",
    "The green sauce could be guacamole or a salsa verde.",
    "Rice mounds overlap, so the exact count is approximate."
  ]
}
```

## Test only: second look at the hidden meat in meal 29

Not part of the app. The same question went to both models.

```text
This plate has jollof rice, shredded cabbage salad and pepper sauce. Look closely at the pieces in or under the sauce. Are they a separate food such as meat or fish, or only part of the sauce? List what they could be, including chicken, fish, goat and beef, with a likelihood from 0 to 1 and the visual evidence for each. Set can_be_identified to false if the photo does not show enough to tell.
```

Opus 4.8:

```json
{
  "what_is_visible": "Two mounds of reddish-brown jollof rice occupy the center of a white plate. To the right is shredded cabbage and carrot salad, with what appears to be a piece of fried/browned protein partially hidden beneath the cabbage. On the lower left is a dark red-brown pepper sauce (shito/pepper paste) with chunky texture, and a small dollop of green sauce.",
  "is_separate_food": true,
  "candidates": [
    {
      "food": "chicken",
      "likelihood": 0.45,
      "visual_evidence": "A browned, fried-looking piece of protein is visible under the shredded cabbage on the right side, consistent with fried chicken commonly served with jollof."
    },
    {
      "food": "fish",
      "likelihood": 0.2,
      "visual_evidence": "The browned protein under the cabbage could be fried fish, which is also a common accompaniment, but no distinct fish skin, fins or flaky texture is clearly visible."
    },
    {
      "food": "beef",
      "likelihood": 0.2,
      "visual_evidence": "The chunky dark bits within the red pepper sauce could be ground or minced beef, as some pepper/shito sauces contain meat, though it may just be chili paste."
    },
    {
      "food": "goat",
      "likelihood": 0.15,
      "visual_evidence": "Goat is a possible fried meat accompaniment to jollof, but there is no clear bone or distinctive goat meat texture visible to confirm."
    }
  ],
  "can_be_identified": false
}
```

Haiku 5.5:

```json
{
  "what_is_visible": "A red-orange pepper sauce pooled at the lower left of the jollof rice, with small, dark, finely textured particles and no clearly distinct chunks of meat or fish. Nearby there is a green paste, shredded cabbage and carrot slaw, and a brown crispy item partly hidden behind the slaw on the right.",
  "is_separate_food": false,
  "candidates": [
    {
      "food": "pepper sauce ingredients (ground or chopped peppers, onion, tomato)",
      "likelihood": 0.7,
      "visual_evidence": "The sauce has a uniform, fine, grainy texture with tiny red and dark flecks consistent with blended or chopped peppers and aromatics, and no discrete protein pieces are visible."
    },
    {
      "food": "ground dried fish or shrimp mixed into the sauce",
      "likelihood": 0.1,
      "visual_evidence": "Only very small, dark particles are visible, too small and indistinct to confirm seafood."
    },
    {
      "food": "finely minced chicken or beef in the sauce",
      "likelihood": 0.1,
      "visual_evidence": "Some darker specks could be minced meat, but they are too small and blended to distinguish from pepper or onion pieces."
    },
    {
      "food": "goat meat",
      "likelihood": 0.05,
      "visual_evidence": "No recognizable goat meat texture, fat, or bone fragments are visible in the sauce."
    }
  ],
  "can_be_identified": false
}
```

## Where information is lost

| Where | What is lost |
|---|---|
| Malformed foods | A food with invalid fields is dropped. The number dropped is saved, and the food is still in `raw_response`. |
| Alternatives | At most 4 alternative foods and 4 cooking methods are kept per food, and 8 uncertainties per photo. |
| Merged repeats | When identical foods merge, only the highest confidence is kept. |
| Uncertainties | M1's notes are saved with the analysis, but the user does not see them when foods were identified. They are left off the page to keep it simple. |
| Portion difficulty | The quality check's reasons are saved for M2 but are not sent to M1. This is deliberate. |

Since 2026-12-26 each AI stage saves its tokens and cost, and M1 saves the
model's exact reply. Everything the cleaning step above changes or drops can be
recovered from that reply.

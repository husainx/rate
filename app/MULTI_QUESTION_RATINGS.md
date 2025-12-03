# Multi-Question Ratings with Progress Tracking

## Overview

This feature extends the rating system to support multiple questions per rating, allowing device profiles to have custom question sets. Users see progress indicators as they answer questions, and the system supports multiple question types: rating scales, multiple choice, text input, and yes/no questions.

## Database Schema

### Tables

#### `rating_questions`
Stores questions configured per device profile.

**Fields:**
- `id` (serial, primary key)
- `device_profile_id` (integer, foreign key to device_profiles)
- `question_text` (text, not null) - The question prompt
- `question_type` (varchar(20), not null) - One of: 'rating', 'multiple_choice', 'text', 'yes_no'
- `order` (integer, default 0) - Display order (can be set manually or via drag-and-drop)
- `required` (boolean, default true) - Whether the question must be answered
- `options` (jsonb) - For multiple choice questions:
  - Simple format: `string[]` - Array of option strings
  - With randomize: `{ options: string[], randomize: boolean }` - Options with randomization flag
- `emoji_collection_id` (integer, foreign key to emoji_collections, nullable) - Emoji collection for rating questions (overrides device profile's emoji collection)
- `created_at` (timestamp)
- `updated_at` (timestamp)

**Indexes:**
- `rating_questions_device_profile_id_idx` on `device_profile_id`

#### `device_profiles`
Device profiles can have emoji collections assigned.

**Fields:**
- `id` (serial, primary key)
- `vendor_id` (integer, foreign key to vendors)
- `name` (varchar(120), not null)
- `pre_rating_message` (text, nullable)
- `post_rating_message` (text, nullable)
- `emoji_collection_id` (integer, foreign key to emoji_collections, nullable) - Emoji collection for rating questions
- `created_at` (timestamp)
- `updated_at` (timestamp)

#### `vendor_emoji_collections`
Junction table for many-to-many relationship between vendors and emoji collections. Super admins can assign multiple emoji collections to vendors.

**Fields:**
- `id` (serial, primary key)
- `vendor_id` (integer, foreign key to vendors, cascade delete)
- `emoji_collection_id` (integer, foreign key to emoji_collections, cascade delete)
- `created_at` (timestamp)

**Indexes:**
- `unique_vendor_collection` - Unique constraint on (vendor_id, emoji_collection_id)
- `vendor_emoji_collections_vendor_id_idx` on `vendor_id`
- `vendor_emoji_collections_emoji_collection_id_idx` on `emoji_collection_id`

#### `rating_answers`
Stores individual answers to questions for each rating.

**Fields:**
- `id` (serial, primary key)
- `rating_id` (integer, foreign key to ratings, cascade delete)
- `question_id` (integer, foreign key to rating_questions, cascade delete)
- `answer_value` (text, not null) - The answer (score as string, text, option index, etc.)
- `answer_data` (jsonb) - Optional complex answer data
- `created_at` (timestamp)

**Indexes:**
- `rating_answers_rating_id_idx` on `rating_id`
- `rating_answers_question_id_idx` on `question_id`

### Backward Compatibility

The existing `ratings.score` field is maintained for backward compatibility. The system:
- Uses `ratings.score` if no question answers are provided
- Calculates score from rating-type question answers when available
- Falls back to `ratings.score` for analytics if no rating answers exist

## API Endpoints

### Rating Questions Management

#### GET `/api/rating-questions?deviceProfileId={id}`
Fetches all questions for a device profile, ordered by `order` field.

**Response:**
```json
[
  {
    "id": 1,
    "deviceProfileId": 1,
    "questionText": "How was your experience?",
    "questionType": "rating",
    "order": 0,
    "required": true,
    "options": null,
    "createdAt": "2025-01-01T00:00:00Z",
    "updatedAt": "2025-01-01T00:00:00Z"
  }
]
```

#### POST `/api/rating-questions`
Creates a new question (admin only).

**Request Body:**
```json
{
  "deviceProfileId": 1,
  "questionText": "How satisfied were you?",
  "questionType": "rating",
  "order": 0,
  "required": true,
  "options": null
}
```

**For multiple choice:**
```json
{
  "deviceProfileId": 1,
  "questionText": "What did you like most?",
  "questionType": "multiple_choice",
  "order": 1,
  "required": false,
  "options": ["Service", "Food", "Atmosphere", "Price"],
  "emojiCollectionId": null
}
```

**For multiple choice with randomization:**
```json
{
  "deviceProfileId": 1,
  "questionText": "What did you like most?",
  "questionType": "multiple_choice",
  "order": 1,
  "required": false,
  "options": {
    "options": ["Service", "Food", "Atmosphere", "Price"],
    "randomize": true
  },
  "emojiCollectionId": null
}
```

**For rating question with emoji collection:**
```json
{
  "deviceProfileId": 1,
  "questionText": "How was your experience?",
  "questionType": "rating",
  "order": 0,
  "required": true,
  "options": null,
  "emojiCollectionId": 5
}
```

#### PUT `/api/rating-questions/:id`
Updates an existing question (admin only).

**Request Body:**
```json
{
  "questionText": "Updated question text",
  "questionType": "text",
  "order": 2,
  "required": false,
  "options": null
}
```

#### DELETE `/api/rating-questions/:id`
Deletes a question (admin only).

### Vendor Emoji Collections Management

#### POST `/api/vendors/:id/emoji-collections`
Assigns an emoji collection to a vendor (super admin only).

**Request Body:**
```json
{
  "emojiCollectionId": 3
}
```

#### DELETE `/api/vendors/:id/emoji-collections/:collectionId`
Removes an emoji collection from a vendor (super admin only).

### Device Profiles Management

#### PUT `/api/device-profiles`
Updates a device profile, including emoji collection assignment.

**Request Body:**
```json
{
  "id": 1,
  "name": "Standard Profile",
  "emojiCollectionId": 2
}
```

### Ratings Submission

#### POST `/api/ratings`
Submit a rating with question answers.

**Request Body (New Format):**
```json
{
  "deviceToken": "uuid-here",
  "score": 5,  // Optional, for backward compatibility
  "answers": [
    {
      "questionId": 1,
      "answerValue": "5",
      "answerData": null
    },
    {
      "questionId": 2,
      "answerValue": "Service",
      "answerData": null
    }
  ],
  "customerName": "John Doe",
  "contact": "john@example.com",
  "comment": "Great experience!"
}
```

**Request Body (Backward Compatible - Old Format):**
```json
{
  "deviceToken": "uuid-here",
  "score": 5,
  "comment": "Great experience!"
}
```

#### GET `/api/ratings`
Returns ratings with question answers included.

**Response:**
```json
{
  "data": [
    {
      "id": 1,
      "score": 5,
      "comment": "Great!",
      "customerName": "John",
      "contact": "john@example.com",
      "createdAt": "2025-01-01T00:00:00Z",
      "answers": [
        {
          "questionId": 1,
          "questionText": "How was your experience?",
          "questionType": "rating",
          "answerValue": "5",
          "answerData": null
        }
      ],
      "device": { "label": "Device 1" },
      "location": { "name": "Location 1" }
    }
  ],
  "pagination": { "page": 1, "limit": 20, "total": 100, "totalPages": 5 }
}
```

## Admin UI Implementation

### Device Profiles Page - Profile and Question Management

The device profiles page (`src/app/(admin)/ascend/device-profiles/page.tsx`) allows managing device profiles and their questions.

#### Assigning Emoji Collection to Device Profile

1. Edit a device profile
2. Select an emoji collection from the dropdown
3. Only emoji collections assigned to the vendor are available
4. Save the profile

### Super Admin - Vendor Emoji Collections

Super admins can assign multiple emoji collections to vendors:

1. Navigate to Vendors page (super admin only)
2. For each vendor, assign emoji collections:
   - Select an emoji collection from available collections
   - Click to assign
   - Multiple collections can be assigned to each vendor
3. Vendors can then use these assigned collections for their device profiles and questions

### Device Profiles Page - Question Management

The device profiles page includes a "Manage Questions" button for each profile.

#### Opening Question Management

1. Click "Manage Questions" button on any device profile row
2. A dialog opens showing:
   - Add New Question form
   - List of existing questions

#### Adding a Question

1. Fill in the question form:
   - **Question Text**: The question prompt (required)
   - **Question Type**: Select from dropdown:
     - `rating` - 1-5 scale (uses emoji collection)
     - `multiple_choice` - Select one option
     - `text` - Free text input
     - `yes_no` - Yes/No buttons
   - **Order**: Set the display order (defaults to next available number)
   - **Required**: Toggle to make question mandatory
   - **Options** (for multiple choice):
     - Add option strings using "Add Option" button
     - Drag options to reorder them
     - Toggle "Randomize option order" to show options in random order to each user
   - **Emoji Collection** (for rating questions): Select an emoji collection (optional, overrides device profile's emoji collection)
2. Click "Add Question" button
3. Question appears in the list below

#### Editing a Question

1. Click the edit icon (pencil) next to a question
2. Modify the fields inline
3. Click "Save" to update or "Cancel" to discard

#### Deleting a Question

1. Click the delete icon (trash) next to a question
2. Confirm deletion in the dialog
3. Question is removed immediately

#### Reordering Questions

1. **Drag and Drop**: Click and drag the grip handle (⋮⋮) on the left side of any question
2. **Manual Order**: Set the order number in the edit form
3. Order is saved automatically when dragging
4. Questions are displayed in order on the kiosk

#### Reordering Multiple Choice Options

1. **Drag and Drop**: Click and drag the grip handle (⋮⋮) next to each option
2. Options maintain their order when saved
3. If "Randomize option order" is enabled, options will be shown in random order to each user (but the saved order is preserved for editing)

#### Question Type Details

**Rating Questions:**
- Uses emoji collection in this priority order:
  1. Question's assigned emoji collection (if set)
  2. Device profile's assigned emoji collection (if set)
  3. Vendor's default emoji pack (fallback)
- Auto-advances to next question after selection
- First rating question's answer becomes the primary `score`
- Emoji collections are filtered to only show collections assigned to the vendor

**Multiple Choice:**
- Add options using the "Add Option" button
- Drag options to reorder them
- Toggle "Randomize option order" to show options in random order to each user
- Each option appears as a clickable button
- Auto-advances after selection

**Text Questions:**
- Provides a textarea for free-form input
- Max length: 1000 characters
- Requires manual "Next" button click

**Yes/No Questions:**
- Two large buttons: "Yes" and "No"
- Auto-advances after selection

### Ratings Page - Viewing Answers

The ratings page (`src/app/(admin)/ascend/ratings/page.tsx`) displays question answers for each rating.

#### Viewing Question Answers

1. Ratings table includes a "Questions" column
2. Click the question count button (e.g., "3 questions")
3. Row expands to show all questions and answers:
   - Question text
   - Question type
   - Answer value
4. Click again to collapse

#### CSV Export

The CSV export includes:
- Standard columns: ID, Date, Location, Device, Score, Customer Name, Contact, Comment
- Dynamic columns: One column per unique question text
  - Format: "Question: [question text]"
  - Contains the answer value for that question

## Kiosk UI Implementation

### Question Flow

The kiosk page (`src/app/(kiosk)/kiosk/page.tsx`) displays questions one at a time with progress tracking.

#### Progress Indicators

1. **Progress Bar**: Shows "Question X of Y" and percentage complete
2. **Step Indicator Dots**:
   - Current question: Larger, primary color
   - Completed questions: Filled, primary color (60% opacity)
   - Future questions: Unfilled, muted color

#### Question Display

Each question screen shows:
- Vendor logo (if configured)
- Pre-rating message (if configured)
- Progress bar and step indicator
- Question text
- Required indicator (* Required)
- Question-specific input UI
- Navigation buttons (Previous/Next) for non-rating questions

#### Question Type UI Components

**Rating (1-5 Scale):**
```tsx
// Displays 5 emoji buttons in a row
// Uses emoji collection in priority:
//   1. Question's emoji collection (if assigned)
//   2. Device profile's emoji collection (if assigned)
//   3. Vendor's default emoji pack (fallback)
// Auto-advances after selection
// Shows selected state with ring highlight
```

**Multiple Choice:**
```tsx
// Displays each option as a large button
// Options are shown in order (or randomized if enabled)
// Shows selected state
// Auto-advances after selection
```

**Text Input:**
```tsx
// Large textarea
// Character counter (if applicable)
// Manual "Next" button required
```

**Yes/No:**
```tsx
// Two large buttons side-by-side
// Shows selected state
// Auto-advances after selection
```

#### Navigation

- **Previous Button**: Appears when not on first question
- **Next Button**:
  - Disabled if required question is unanswered
  - Shows "Finish" on last question
- **Auto-advance**: Rating, multiple choice, and yes/no questions auto-advance after 300ms

#### Validation

- Required questions must be answered before proceeding
- "Next" button is disabled until required questions are answered
- Visual feedback shows which questions are required

#### Submission

1. After answering all questions, "Thank you" screen appears
2. "Tell us more" button shows optional feedback form
3. Feedback form includes:
   - Name (optional)
   - Contact (optional)
   - Comment (optional)
4. Submit button sends all answers in single API call

### Backward Compatibility

If a device profile has no questions configured:
- Falls back to old single rating screen
- Uses existing emoji selection UI
- Maintains existing submission flow

## Implementation Guide

### Setting Up Questions for a Device Profile

1. **Navigate to Device Profiles**:
   - Go to `/admin/device-profiles` (or `/ascend/device-profiles`)
   - Find the device profile you want to configure

2. **Open Question Management**:
   - Click "Manage Questions" button
   - Dialog opens with question management interface

3. **Add Questions**:
   - Fill in question text
   - Select question type
   - Configure options (for multiple choice)
   - Set required/optional
   - Click "Add Question"

4. **Order Questions**:
   - Drag questions by the grip handle to reorder
   - Or set order number manually in the edit form
   - Questions are displayed in order on kiosk

5. **Order Multiple Choice Options**:
   - Drag options by the grip handle to reorder
   - Options maintain their order when saved
   - Enable "Randomize option order" to show options in random order to users

5. **Save**:
   - Questions are saved immediately
   - No need to save the device profile separately

### Example Question Sets

#### Simple Rating Only
```
1. How was your experience? (rating, required)
```

#### Multi-Question Survey
```
1. How was your experience? (rating, required)
2. What did you like most? (multiple_choice, required)
   Options: Service, Food, Atmosphere, Price
3. Any additional comments? (text, optional)
4. Would you recommend us? (yes_no, required)
```

#### Detailed Feedback
```
1. Overall satisfaction (rating, required)
2. Service quality (rating, required)
3. Food quality (rating, required)
4. Value for money (rating, required)
5. What could we improve? (text, optional)
6. Would you visit again? (yes_no, required)
```

### Best Practices

1. **Question Order**:
   - Start with overall rating question
   - Follow with specific aspects
   - End with optional text questions

2. **Required vs Optional**:
   - Make overall rating required
   - Make detailed questions optional to reduce friction
   - Balance between data collection and user experience

3. **Question Types**:
   - Use rating for quantitative feedback
   - Use multiple choice for structured qualitative feedback
   - Use text for open-ended feedback
   - Use yes/no for simple binary questions

4. **Progress Tracking**:
   - Keep question sets concise (3-7 questions recommended)
   - Users see progress, so longer surveys are acceptable
   - Consider making later questions optional

5. **Analytics**:
   - Rating questions contribute to overall score calculation
   - Other question types provide qualitative insights
   - Use CSV export to analyze question-specific responses

## Analytics Integration

The analytics dashboard automatically works with the new question system:

- **Score Calculation**: Uses rating-type question answers when available, falls back to `ratings.score`
- **Stats Aggregation**: Daily and hourly stats are calculated from rating answers
- **Backward Compatibility**: Existing ratings with only `score` continue to work

### Viewing Question-Specific Analytics

1. Export ratings to CSV
2. Filter by question columns
3. Analyze answer distributions per question

## Migration Notes

### Running the Migrations

1. **Initial Migration**: The migration file is at `drizzle/0008_wide_komodo.sql`
   - Creates `rating_questions` and `rating_answers` tables
   - Run: `npm run db:migrate` (or your migration command)

2. **Emoji Collection Support Migration** (to be generated):
   - Adds `emoji_collection_id` to `device_profiles` table
   - Adds `emoji_collection_id` to `rating_questions` table
   - Creates `vendor_emoji_collections` junction table
   - Run: `npm run db:generate` then `npm run db:migrate`

3. Tables are created with proper indexes and foreign keys

### Data Migration

- Existing ratings remain unchanged
- New ratings use the question system
- Device profiles can be configured with questions via admin UI
- No data migration script needed - questions are added manually
- Existing `emoji_pack_id` on vendors remains for backward compatibility
- New `vendor_emoji_collections` table allows multiple collections per vendor
- Device profiles and questions can be assigned emoji collections after migration

### Backward Compatibility

- Old ratings (single score) continue to work
- Analytics calculate from both old and new formats
- Kiosk falls back to old UI if no questions configured
- API accepts both old and new submission formats

## Troubleshooting

### Questions Not Appearing on Kiosk

1. Check device profile has `deviceProfileId` set
2. Verify questions exist for that device profile
3. Check browser console for API errors
4. Ensure device profile is assigned to the device

### Answers Not Saving

1. Verify question IDs match between questions and answers
2. Check API response for errors
3. Ensure `questionId` is a number (not string) in answers array
4. Check database foreign key constraints

### Progress Not Updating

1. Verify `answers` state is being updated correctly
2. Check question IDs are consistent (string vs number)
3. Ensure `currentQuestionIndex` updates properly

### Analytics Not Reflecting Question Answers

1. Run stats refresh: `/api/cron/refresh-daily-stats` and `/api/cron/refresh-hourly-stats`
2. Verify rating-type questions exist
3. Check that answers contain valid score values (1-5) for rating questions

## API Examples

### Creating a Question Set

```typescript
// Create rating question
await fetch('/api/rating-questions', {
  method: 'POST',
  body: JSON.stringify({
    deviceProfileId: 1,
    questionText: 'How was your experience?',
    questionType: 'rating',
    order: 0,
    required: true
  })
});

// Create multiple choice question
await fetch('/api/rating-questions', {
  method: 'POST',
  body: JSON.stringify({
    deviceProfileId: 1,
    questionText: 'What did you like most?',
    questionType: 'multiple_choice',
    order: 1,
    required: false,
    options: ['Service', 'Food', 'Atmosphere']
  })
});
```

### Submitting a Rating with Answers

```typescript
await fetch('/api/ratings', {
  method: 'POST',
  body: JSON.stringify({
    deviceToken: 'uuid-here',
    answers: [
      { questionId: 1, answerValue: '5' },
      { questionId: 2, answerValue: 'Service' },
      { questionId: 3, answerValue: 'Great experience overall!' }
    ],
    customerName: 'John Doe',
    contact: 'john@example.com'
  })
});
```

## UI Component Reference

### Progress Bar Component
Located in kiosk page, shows:
- Current question number / total
- Percentage complete
- Visual progress bar

### Step Indicator Component
Shows dots for each question:
- Current: Primary color, larger
- Completed: Primary color, 60% opacity
- Future: Muted color

### Question Type Components

All question components are in the kiosk page's rating screen section:
- Rating: Emoji buttons with selection highlight
- Multiple Choice: Button list with selection state
- Text: Textarea with character limit
- Yes/No: Two-button selection

## Emoji Collection Management

### Hierarchy

Emoji collections are used in the following priority order for rating questions:

1. **Question-level emoji collection** (if assigned to the question)
2. **Device profile emoji collection** (if assigned to the device profile)
3. **Vendor default emoji pack** (fallback, from vendor's `emoji_pack_id`)

### Super Admin Workflow

1. **Create Emoji Collections**: Create emoji collections in the Emoji Collections page
2. **Assign to Vendors**:
   - Go to Vendors page (super admin only)
   - For each vendor, assign multiple emoji collections
   - Vendors can only use collections assigned to them
3. **Vendors Assign to Profiles**:
   - Vendors can assign emoji collections to their device profiles
   - Only collections assigned to the vendor are available
4. **Vendors Assign to Questions**:
   - When creating/editing rating questions, vendors can assign emoji collections
   - Only collections assigned to the vendor are available
   - This overrides the device profile's emoji collection for that specific question

### Multiple Choice Options

- **Ordering**: Options can be reordered by dragging the grip handle
- **Randomization**: Enable "Randomize option order" to show options in random order to each user
- **Format**: Options are stored as:
  - Simple: `["Option 1", "Option 2"]`
  - With randomize: `{ "options": ["Option 1", "Option 2"], "randomize": true }`

## Future Enhancements

Potential improvements:
- Question templates/presets
- Conditional questions (show based on previous answers)
- Question analytics dashboard
- Export question-specific reports
- Question validation rules (min/max length, regex patterns)
- Bulk question import/export
- Question versioning

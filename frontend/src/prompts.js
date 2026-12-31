// Suggestions are editable prompts. Nothing is sent until the user submits the form.
export const promptSets = [
  [
    [
      'coding',
      'Build a REST API',
      'Help me design a REST API for a campus lost-and-found board. Start with the three most important routes.',
    ],
    [
      'study',
      'Revise SQL joins',
      'Teach me INNER JOIN and LEFT JOIN using students and club memberships. Give me a quick quiz at the end.',
    ],
    [
      'interview',
      'Prep for a viva',
      'Act as my project examiner. Ask one question at a time about my React and Flask chat dashboard and follow up on my answers.',
    ],
    [
      'creative',
      'Pitch my project',
      'Help me explain my final-year project in a 45-second demo. Ask what problem it solves before writing the pitch.',
    ],
  ],
  [
    [
      'coding',
      'Debug a hook',
      'My React effect makes two network requests in development. Help me identify the cause and fix stale responses.',
    ],
    [
      'study',
      'Trace a JWT',
      'Walk me through one sign-in and one authorized request. Explain where the Google ID token ends and the app JWT begins.',
    ],
    [
      'interview',
      'Mock interview',
      'Interview me for a junior full-stack role. Give me one debugging problem, wait for my answer, then review my reasoning.',
    ],
    [
      'creative',
      'Polish a README',
      'I will paste my README. Help me turn the opening into a short description and a useful first-run example.',
    ],
  ],
  [
    [
      'coding',
      'Plan a test',
      'Help me write a Flask test proving one student cannot access another student’s private conversation.',
    ],
    [
      'study',
      'Learn indexing',
      'Use a library catalogue to explain why a MongoDB compound index starts with the owner ID and ends with the update time.',
    ],
    [
      'interview',
      'Explain a bug',
      'Ask me about a tricky bug I fixed. Help me explain the symptom, root cause and verification in under a minute.',
    ],
    [
      'creative',
      'Name a side project',
      'Suggest five short names for a study planner that groups revision around upcoming exams. Explain each choice in one line.',
    ],
  ],
]

// Only labels and drafting tips are public. All system prompts stay on the server.
export const previewPersonas = [
  ['general', 'General Assistant', 'Ask a question or pick a prompt to edit.'],
  ['coding', 'Coding Expert', 'Describe the problem and include a small code sample.'],
  ['study', 'Study Tutor', 'Choose a topic and tell me which part is unclear.'],
  ['interview', 'Interview Coach', 'Describe the role and the skills you want to practise.'],
  ['creative', 'Creative Writer', 'Start with your audience and the tone you want.'],
].map(([id, name, description]) => ({ id, name, description }))

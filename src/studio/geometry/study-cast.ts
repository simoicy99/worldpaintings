/**
 * Measured human figures for the registered NGA studies. Each painting key lists only the individually legible
 * foreground walkers, sitters and boaters. Very distant people and crowds stay as paint rather than inventing
 * figures, and paintings without a reliable foreground silhouette have no entry. The primary figure is listed first.
 *
 * Units: `box` is [left, top, right, bottom] in normalised image coordinates (0 to 1, origin top left, whole
 * painting), tightly wrapping the silhouette including hat, feet or visible skirt ends. Separate props such as
 * oars, boats, baskets held apart from the body, horses and ladders are excluded. Small people are measured on
 * the thumbnail and are approximate to roughly 0.01 to 0.02; check them against the original before relying on
 * fine placement.
 *
 * Colours are approximate #rrggbb values matched by eye from each painting. `lean` is the fractional width offset
 * of the head centre from the box centre (negative when the head is left, positive when right). `parasol` is
 * [centreU, centreV, radiusU, hex] for a canopy disk held above the person. `rear` is true only where the back
 * is clearly the visible side. `boat` is true for figures seated or standing inside a boat, so the hull can be
 * drawn over their lower body.
 */
export interface StudyPerson {
  box: [number, number, number, number];
  coat: string;
  hem: string;
  hair: string;
  hat?: string;
  style: 'skirt' | 'trousers' | 'sit' | 'stoop' | 'row';
  lean?: number;
  parasol?: [number, number, number, string];
  rear?: boolean;
  boat?: boolean;
}

export const STUDY_CAST: Record<string, StudyPerson[]> = {
  // Van Gogh, farm with a blue walker in tan trousers on the path
  'nga-52178': [
    { box: [0.135, 0.52, 0.195, 0.72], coat: '#3f6a9a', hem: '#b9a27a', hair: '#3a2a20', style: 'trousers', lean: 0.09 },
  ],
  // Monet, garden path with a child in white and pink
  'nga-52189': [
    { box: [0.579, 0.537, 0.65, 0.68], coat: '#f1efe9', hem: '#e6a6b8', hair: '#c8a46a', style: 'skirt', rear: true },
  ],
  // Garden with a stooped gardener bending over the beds
  'nga-52198': [
    { box: [0.577, 0.735, 0.682, 0.93], coat: '#6b5a4e', hem: '#3e3f36', hair: '#5a4a32', hat: '#8c8067', style: 'stoop', lean: -0.05 },
  ],
  // Van Gogh, olive pickers: a light warm dress and a figure in beige trousers and an olive top
  'nga-46627': [
    { box: [0.55, 0.552, 0.626, 0.797], coat: '#ecd3ad', hem: '#e0c094', hair: '#3b2a20', style: 'skirt' },
    { box: [0.431, 0.414, 0.498, 0.622], coat: '#6e6b3c', hem: '#d8c9a4', hair: '#2e2620', style: 'trousers' },
  ],
  // Woman in blue skirt and white hat on the garden path
  'nga-110067': [
    { box: [0.08, 0.55, 0.19, 0.761], coat: '#3e6fb0', hem: '#3b68a8', hair: '#4a3220', hat: '#f0ece2', style: 'skirt' },
  ],
  // Garden scene with a red haired woman in a dark dress and a stooped woman in a straw hat and blue dress
  'nga-52205': [
    { box: [0.368, 0.25, 0.495, 0.62], coat: '#2b2630', hem: '#2b2630', hair: '#b5482c', style: 'skirt' },
    { box: [0.18, 0.254, 0.33, 0.65], coat: '#4a6f9e', hem: '#3c5f8c', hair: '#5a4330', hat: '#d8c48a', style: 'stoop' },
  ],
  // Renoir, Pont Neuf crowd: only the foreground walkers are modelled
  'nga-52202': [
    { box: [0.523, 0.811, 0.574, 0.978], coat: '#2c2f36', hem: '#25282e', hair: '#3a2a20', style: 'trousers' },
    { box: [0.721, 0.846, 0.774, 1], coat: '#f0ece4', hem: '#e2ded4', hair: '#4a3a2a', style: 'skirt' },
    { box: [0.16, 0.79, 0.224, 0.949], coat: '#2b2a33', hem: '#2b2a33', hair: '#3a2a20', style: 'skirt' },
    { box: [0.361, 0.755, 0.406, 0.895], coat: '#d8d2c4', hem: '#3a3a40', hair: '#5a4330', style: 'skirt' },
    { box: [0.217, 0.76, 0.264, 0.88], coat: '#3a4450', hem: '#2c3038', hair: '#3a2a20', style: 'trousers' },
  ],
  // Renoir, Oarsmen at Chatou: the standing man in a white coat, the woman in a red and navy skirt and a brown man
  'nga-39759': [
    { box: [0.313, 0.289, 0.447, 0.93], coat: '#f0eee8', hem: '#2a2d38', hair: '#4a3024', hat: '#d8c9a0', style: 'trousers' },
    { box: [0.132, 0.325, 0.271, 0.938], coat: '#b8473f', hem: '#2e3a5a', hair: '#4a3024', style: 'skirt' },
    { box: [0.005, 0.318, 0.136, 0.756], coat: '#6b4a32', hem: '#3a3430', hair: '#3a2a20', style: 'trousers' },
  ],
  // Caillebotte, the rower in a white hat and white blouse in a row boat
  'nga-66404': [
    { box: [0.447, 0.314, 0.68, 0.76], coat: '#eeeae2', hem: '#3c5a86', hair: '#6b4a2e', hat: '#f0ece2', style: 'row', boat: true },
  ],
  // Boy or man in a yellow coat standing in the boat by the quay
  'nga-52244': [
    { box: [0.532, 0.62, 0.597, 0.779], coat: '#e6c84a', hem: '#4a4a52', hair: '#4a3a2a', style: 'trousers', boat: true },
  ],
  // Dusk river, dark figure seated in a boat seen from behind
  'nga-47184': [
    { box: [0.53, 0.345, 0.658, 0.539], coat: '#34302b', hem: '#2e2c2a', hair: '#3a2a20', style: 'sit', rear: true, boat: true },
  ],
  // Monet, woman in a slate blue dress by the fence
  'nga-66429': [
    { box: [0.676, 0.65, 0.75, 0.84], coat: '#6a7b93', hem: '#55647a', hair: '#3a2a22', style: 'skirt' },
  ],
  // Dark walking man on the street with carts
  'nga-89681': [
    { box: [0.744, 0.674, 0.806, 0.86], coat: '#2e3036', hem: '#2a2a2e', hair: '#2a2a2a', style: 'trousers' },
  ],
  // Village square with a basket carrier, a dark coat and a red blouse
  'nga-54132': [
    { box: [0.37, 0.614, 0.473, 0.933], coat: '#2b2a35', hem: '#2b2a35', hair: '#2a1d17', hat: '#ece8e0', style: 'skirt' },
    { box: [0.626, 0.65, 0.709, 0.882], coat: '#2e2c2a', hem: '#2b2a2a', hair: '#2a1d17', style: 'trousers' },
    { box: [0.717, 0.655, 0.82, 0.903], coat: '#b5352d', hem: '#2b2b33', hair: '#2a1d17', style: 'skirt' },
  ],
  // River bank with a standing figure in a dark dress
  'nga-43430': [
    { box: [0.348, 0.724, 0.412, 0.88], coat: '#4a4440', hem: '#3a3530', hair: '#3a2a20', style: 'skirt' },
  ],
  // Dutch street with a dark-clad woman and a basket carrier
  'nga-52375': [
    { box: [0.757, 0.751, 0.831, 0.874], coat: '#2a2a30', hem: '#2a2a30', hair: '#4a3426', hat: '#262624', style: 'skirt' },
    { box: [0.327, 0.746, 0.399, 0.878], coat: '#d6cdb9', hem: '#3a3a40', hair: '#5a3f2a', hat: '#e8e4d8', style: 'skirt' },
  ],
  // Monet, woman in a blue and white dress under a dark green parasol, with a child in light trousers
  'nga-61379': [
    {
      box: [0.354, 0.14, 0.747, 0.727],
      coat: '#c9d6e6',
      hem: '#b8c7dc',
      hair: '#4a3a32',
      hat: '#3a3431',
      style: 'skirt',
      lean: 0.22,
      parasol: [0.44, 0.09, 0.189, '#2e5b3a'],
    },
    { box: [0.217, 0.531, 0.339, 0.686], coat: '#e7e0d5', hem: '#c8c1b5', hair: '#d9b77a', style: 'trousers' },
  ],
  // Mountain landscape with a seated figure in a dark hat under a beige canopy
  'nga-74990': [
    {
      box: [0.174, 0.67, 0.275, 0.873],
      coat: '#2f4a5a',
      hem: '#3a3530',
      hair: '#3a2a20',
      hat: '#2e2a26',
      style: 'sit',
      parasol: [0.327, 0.625, 0.067, '#e7dcb0'],
    },
  ],
  // Seated lady in a pink dress on the riverbank
  'nga-46653': [
    { box: [0.532, 0.745, 0.79, 0.987], coat: '#e8b8c6', hem: '#d98aa0', hair: '#6b4a2e', style: 'sit' },
  ],
  // Walker in a blue dress and white hat by the lane
  'nga-116570': [
    { box: [0.09, 0.498, 0.27, 0.856], coat: '#2d4f72', hem: '#2d4f72', hair: '#3a2a20', hat: '#e0dcd0', style: 'skirt', lean: -0.17 },
  ],
};

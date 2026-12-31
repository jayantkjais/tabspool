import {parseInput} from './importer.js';

const example = `# Weekend trip
https://www.openstreetmap.org/ | City map
https://www.rome2rio.com/ | Train and bus routes
https://www.weather.gov/ | Weather forecast
https://www.openstreetmap.org/ | Map from another window
https://wikivoyage.org/ | Travel notes
https://www.alltrails.com/ | Find a walk

# Reading list
https://www.gutenberg.org/ | Project Gutenberg
https://standardebooks.org/ | Illustrated editions
https://www.loc.gov/ | Library collections
https://archive.org/ | Internet Archive
https://www.gutenberg.org/ | Another book search
https://www.nypl.org/ | Library catalog
chrome://newtab | Blank tab

# Design references
https://fonts.google.com/ | Typeface library
https://www.nasa.gov/ | Space photography
https://www.metmuseum.org/art/collection | Art collection
https://www.si.edu/ | Museum research
https://www.nga.gov/ | National Gallery of Art`;

export function sample() {
  const list=parseInput(example,'Example session');
  list.demo=true;
  return list;
}

# Gumlight

The website at https://gumlightaz.github.io/

| To change | Open |
| --- | --- |
| Words, photos, sections, email | `index.html` |
| Places on the map | `js/places.js` |
| Colours, fonts, spacing | `css/style.css`, part 1 |
| Photo files | `images/` |

## Swap a photo

Upload a new photo to `images/` with exactly the same file name. It replaces the
old one, and the row adjusts to its shape by itself.

## Add a photo

1. Upload it to `images/`. Use small letters and dashes, such as `bondi-sunrise.webp`.
2. In `index.html`, copy this into a `<div class="row">`:

   ```html
   <a class="photo" href="images/bondi-sunrise.webp">
     <img src="images/bondi-sunrise.webp" alt="Sunrise over Bondi Beach" loading="lazy">
   </a>
   ```

The `alt` text describes the photo for Google and for people who can't see it.

Save photos as WebP or JPG, about 2000 pixels on the long side and under 500 KB.

## Credits

Fonts: Libre Caslon Condensed and Libre Franklin, both under the SIL Open Font
Licence (see `fonts/`).

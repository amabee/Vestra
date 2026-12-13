# NASA+ Documentaries

Enable **NASA+ Documentaries** in Vestra Extensions. Find four standalone documentaries under **Films** and four series with 37 episodes under **TV Shows**. Search accepts film, series, and episode titles.

The extension ships a curated catalogue and plays the HLS streams published on [NASA+](https://plus.nasa.gov/). NASA supplies the media and artwork. The extension does not download or rehost the videos and is unaffiliated with NASA. See [NASA’s media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/).

To maintain the catalogue, check the [official documentary pages](https://plus.nasa.gov/topics/documentaries/) and [series index](https://plus.nasa.gov/series/) against src/catalogue.json. Keep episode slugs stable and preserve the ordering shown on each series page. Confirm that a stream identifier is still listed on the corresponding NASA+ video page and returns an HLS manifest before publishing.

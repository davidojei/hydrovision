# HydroVision

Satellite flood mapping and flood-risk lookup for Nigeria.

A U-Net trained on Sentinel-1 radar detects flooded areas, runs across many rainy seasons to build a flood history, and combines that with terrain data to power a map where you click any point and see how likely it is to flood.

> **Status:** in progress. See the table below.

## Why this matters

Flooding hits Nigeria every rainy season: displaced families, destroyed farmland, food price spikes. Ground surveys are slow and often impossible during a flood. Radar satellites see through clouds, so they can map floods when optical imagery cannot.

## What it does

1. **Detect:** segment flooded pixels from Sentinel-1 radar (U-Net, pretrained encoder).
2. **Map a real event:** the 2022 Niger/Benue floods, with flooded area and cropland affected.
3. **Build flood history:** run the model across rainy seasons 2017 to 2025 for one study region.
4. **Estimate risk:** combine flood frequency with terrain (elevation, height above river, slope, rainfall).
5. **Validate honestly:** train on data before 2022, test on the 2022 flood.
6. **Click-to-check demo:** Streamlit map that returns a risk level, seasons flooded, and land use for any point.

## Progress

| Stage | Status |
| --- | --- |
| Repo and environment | in progress |
| Sen1Floods11 data pipeline | not started |
| Threshold baseline | not started |
| U-Net training and evaluation | not started |
| 2022 case study | not started |
| Multi-year flood history | not started |
| Risk model | not started |
| 2022 hold-out validation | not started |
| Streamlit demo | not started |

## Results

Coming soon. Results table, prediction gallery, and the 2022 predicted-vs-actual comparison will go here.

## Limitations

- Historical risk estimate, not a forecast. Not for evacuation or planning decisions.
- Radar can miss floods in dense urban areas and under tree canopy.
- Sentinel-1 revisits every 6 to 12 days, so some flood peaks are missed.
- Training data (Sen1Floods11) has no Nigerian events, so transfer may be imperfect.

## Project structure

```
hydrovision/
  README.md
  requirements.txt        training and data dependencies
  requirements-app.txt    lightweight deps for the demo app
  docs/                   notes, experiment log, model card
  data/                   raw and processed data (not tracked by git)
  notebooks/              exploration and analysis
  src/hydrovision/        reusable code: dataset, model, training, evaluation
  app/                    Streamlit click-to-check demo
  tests/                  tests for the data pipeline
  models/                 checkpoints (not tracked by git)
  outputs/                figures and maps
```

## Setup

```bash
git clone https://github.com/<your-username>/hydrovision.git
cd hydrovision
python -m venv .venv
.venv\Scripts\activate        # Windows (PowerShell)
pip install -r requirements.txt
```

Training runs on a free cloud GPU (Colab or Kaggle). The demo app runs on a CPU:

```bash
pip install -r requirements-app.txt
streamlit run app/streamlit_app.py
```

## Data

- [Sen1Floods11](https://github.com/cloudtostreet/Sen1Floods11): training data (Sentinel-1/2 chips with flood labels).
- Google Earth Engine: Sentinel-1 imagery for Nigeria, ESA WorldCover, DEM, rainfall.

See `data/README.md` for download notes.

## License

To be added.

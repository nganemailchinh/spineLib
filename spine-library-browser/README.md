# Spine Library Browser

Local browser for `D:\spineLib`.

Run:

```bat
Thu-Vien-Spine.bat
```

The app reads `duong-dan.txt` from the project root. If needed, run directly:

```bat
node spine-library-browser\server.js --root "D:\spineLib"
```

The browser saves a local index cache at `spine-library-browser\.cache\library-index.json`.
Use the refresh button in the app after adding/removing assets, or start with:

```bat
node spine-library-browser\server.js --refresh
```

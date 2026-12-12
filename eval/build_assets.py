from pathlib import Path
from json import dumps
root=Path(__file__).resolve().parent
def source(name):
    return dumps((root/name).read_text())
(root/'assets.mjs').write_text('export const page='+source('lab.html')+',app='+source('app.js'))
(root/'bridge.mjs').write_text('export default '+source('bridge.py'))

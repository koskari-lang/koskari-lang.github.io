x = 6
x = 7
x += 1

def f(x, y=2):
    return x + y

class Counter:
    def __init__(self, start=0):
        self.n = start

    def bump(self):
        self.n += 1
        return self.n

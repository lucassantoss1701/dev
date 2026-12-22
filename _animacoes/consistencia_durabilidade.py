"""Animações dos artigos "Consistência" e "Durabilidade", feitas com Manim (https://www.manim.community).

Cada cena é um passo a passo clicável, feito com Manim Slides (https://manim-slides.eertmans.be).
Para gerar (precisa de: pip install manim manim-slides):

    manim render -qh _animacoes/consistencia_durabilidade.py CommitEQueda
    manim-slides convert CommitEQueda assets/slides/durabilidade/commit-e-queda.html -ccdn_url=../../vendor/reveal.js -creveal_theme=white -cbackground_color=white -ccontrols=true -cprogress=true -cslide_number=true -cloop=false -ccontrols_tutorial=false
"""
from manim import *
from manim_slides import Slide

config.background_color = WHITE

AZUL = "#2b59c3"
AZUL_CLARO = "#dbe4f7"
TINTA = "#1f2430"
CINZA = "#8a93a6"
CINZA_CLARO = "#eef0f4"
AMARELO = "#e0a400"
LARANJA = "#c2410c"
LARANJA_CLARO = "#fde2d4"
FONTE = "DejaVu Sans"


def texto(s, tamanho=28, cor=TINTA, **kw):
    return Text(s, font=FONTE, font_size=tamanho, color=cor, **kw)


def caixa(largura, altura, borda=AZUL, fundo=AZUL_CLARO):
    return Rectangle(width=largura, height=altura, stroke_color=borda, stroke_width=4,
                     fill_color=fundo, fill_opacity=1)


class No(VGroup):
    """Uma caixa com nome em cima e um valor dentro."""

    def __init__(self, nome, valor, largura=3.0, altura=1.2):
        super().__init__()
        self.caixa = caixa(largura, altura)
        self.nome = texto(nome, 26, AZUL, weight=BOLD).next_to(self.caixa, UP, buff=0.18)
        self.valor = texto(valor, 30, weight=BOLD).move_to(self.caixa)
        self.add(self.caixa, self.nome, self.valor)

    def muda(self, valor, cor=TINTA, tamanho=30):
        return Transform(self.valor, texto(valor, tamanho, cor, weight=BOLD).move_to(self.caixa))


class Passo(Slide):
    def comeca(self, titulo, legenda):
        self.play(Write(texto(titulo, 34, weight=BOLD).to_edge(UP, buff=0.45)), run_time=0.8)
        self.legenda = texto(legenda, 26).to_edge(DOWN, buff=0.55)

    def troca(self, s, cor=TINTA):
        return Transform(self.legenda, texto(s, 26, cor).to_edge(DOWN, buff=0.55))


def seta(a, b, cor=AZUL):
    return Arrow(a, b, buff=0.15, color=cor, stroke_width=6, max_tip_length_to_length_ratio=0.12)


class CommitEQueda(Passo):
    def construct(self):
        self.comeca("Onde está o COMMIT quando a energia cai?", "O banco grava o WAL pedindo ao sistema operacional (SO).")
        banco = No("banco", "COMMIT", 2.6, 1.1).move_to(LEFT * 4.6 + UP * 0.6)
        cache = No("cache do SO (memória)", "", 3.4, 1.1).move_to(UP * 0.6)
        disco = No("disco", "", 2.6, 1.1).move_to(RIGHT * 4.6 + UP * 0.6)
        cache.caixa.set_fill(CINZA_CLARO).set_stroke(CINZA)
        self.play(FadeIn(banco), FadeIn(cache), FadeIn(disco), FadeIn(self.legenda))
        self.next_slide()

        # sem fsync
        cenario = texto("Sem fsync", 28, LARANJA, weight=BOLD).next_to(cache, DOWN, buff=0.7)
        self.play(FadeIn(cenario), run_time=0.5)
        reg = texto("WAL", 26, weight=BOLD).move_to(banco.caixa.get_right() + LEFT * 0.4)
        self.play(reg.animate.move_to(cache.caixa), self.troca("O banco chama write(). O registro vai para o cache, na memória."), run_time=0.9)
        self.next_slide()
        ok = texto("OK", 28, LARANJA, weight=BOLD).next_to(banco.caixa, DOWN, buff=0.3)
        self.play(FadeIn(ok), self.troca("O SO responde \"gravado\", e o banco confirma o COMMIT.", LARANJA), run_time=0.8)
        self.next_slide()
        raio = texto("queda de energia", 30, LARANJA, weight=BOLD).next_to(cenario, DOWN, buff=0.35)
        self.play(FadeIn(raio, scale=1.3), FadeOut(reg), cache.caixa.animate.set_stroke(LARANJA),
                  self.troca("A memória se apaga. O disco nunca recebeu o registro.", LARANJA), run_time=0.9)
        self.next_slide()
        self.play(self.troca("O banco tinha dito OK, e a transação sumiu. Isso não é durável.", LARANJA), run_time=0.7)
        self.next_slide()

        # com fsync
        self.play(FadeOut(raio), FadeOut(ok), cache.caixa.animate.set_stroke(CINZA),
                  Transform(cenario, texto("Com fsync", 28, AZUL, weight=BOLD).move_to(cenario)),
                  self.troca("Agora o mesmo COMMIT, com fsync."), run_time=0.7)
        self.next_slide()
        reg = texto("WAL", 26, weight=BOLD).move_to(banco.caixa.get_right() + LEFT * 0.4)
        self.play(reg.animate.move_to(cache.caixa), self.troca("write(): o registro vai para o cache."), run_time=0.8)
        self.next_slide()
        reg2 = reg.copy()
        self.play(reg2.animate.move_to(disco.caixa), disco.caixa.animate.set_fill(AZUL_CLARO),
                  self.troca("fsync(): o banco espera o SO levar o registro até o disco."), run_time=0.9)
        self.next_slide()
        ok = texto("OK", 28, AZUL, weight=BOLD).next_to(banco.caixa, DOWN, buff=0.3)
        self.play(FadeIn(ok), self.troca("Só agora o COMMIT responde OK."), run_time=0.7)
        self.next_slide()
        raio = texto("queda de energia", 30, LARANJA, weight=BOLD).next_to(cenario, DOWN, buff=0.35)
        self.play(FadeIn(raio, scale=1.3), FadeOut(reg),
                  self.troca("A energia cai de novo. O cache se perde, o disco não."), run_time=0.9)
        self.next_slide()
        self.play(FadeOut(raio), self.troca("Ao voltar, o banco relê o WAL do disco e a transação está lá."), run_time=0.8)
        self.wait(0.5)
